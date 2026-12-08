/*---------------------------------------------------------------------------------------------
 *  Formulas in claim text: one flat inline string, never one token per line.
 *
 *  A formula in a patent is MathML. In the source each token is one element
 *  (`<mi>x</mi>`, `<mo>=</mo>`, `<mn>1</mn>`), printed on its own line. Two
 *  sources gave that layout to the reader as text:
 *
 *   - the US claims of the publication index (Google Patents `claims_localized`
 *     text): the tags are removed in the source, the line breaks are not, so a
 *     formula is a run of lines with one token each ("x", "=", "1"), with
 *     indentation and blank lines between them;
 *   - EPO OPS full text: the claim text keeps the white space between the
 *     MathML elements, and the claim reader made a line of each.
 *
 *  `inlineMathMarkup` takes markup that is still there (`<math>…</math>`,
 *  `<maths>…</maths>`) and gives its tokens on one line. `inlineMathRuns` takes
 *  text whose tags are gone and joins each run of token lines to the line
 *  before it. Both keep every token (operators included) in source order.
 *
 *  ASSUMPTION (no production read was possible when this was written): a line
 *  is a token when it has no white space in it and at most MATH_TOKEN_MAX_CHARS
 *  characters. A run is a formula when it has at least MATH_RUN_MIN_TOKENS
 *  token lines and one of them is one or two characters long. Blank lines do
 *  not end a run. A line that is a claim number ("12.") is never a token.
 *--------------------------------------------------------------------------------------------*/
/** The longest line that can be one formula token ("0.0025", "max", "arctan", "∑"). */
export const MATH_TOKEN_MAX_CHARS = 10;
/** The smallest number of token lines that make a formula. */
export const MATH_RUN_MIN_TOKENS = 3;
/** Put formula tokens on one line: one space between tokens, none inside brackets or before a comma. */
export function joinMathTokens(tokens) {
    return tokens
        .map((token) => token.trim())
        .filter(Boolean)
        .join(' ')
        .replace(/([([{]) /g, '$1')
        .replace(/ ([)\]},;])/g, '$1');
}
const XML_ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
/** Decode the character references that formula text can carry. */
function decodeEntities(text) {
    return text.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|lt|gt|amp|quot|apos);/g, (whole, body) => {
        if (body[0] !== '#')
            return XML_ENTITIES[body];
        const code = body[1] === 'x' || body[1] === 'X' ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
        try {
            return String.fromCodePoint(code);
        }
        catch {
            return whole;
        }
    });
}
/** Marks each end of a formula; replaced with one space, with the blanks around it. */
const MARK = '\uE000';
const MARK_EDGE = /[ \t]*\uE000[ \t]*/g;
/** A formula with its markup (`<math>…</math>`, `<maths>…</maths>`, with or without a prefix). */
const MATH_MARKUP = /<((?:[\w.-]+:)?maths?)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
/**
 * Replace each MathML formula that still has its markup with its tokens on one
 * line: `<math><mi>x</mi><mo>=</mo><mn>1</mn></math>` → `x = 1`. Text without
 * such markup comes back as it is.
 */
export function inlineMathMarkup(text) {
    if (!/<(?:[\w.-]+:)?maths?\b/i.test(text))
        return text;
    return text.replace(MATH_MARKUP, (formula) => {
        const tokens = formula
            .split(/<[^>]*>/)
            .map((piece) => decodeEntities(piece).replace(/\s+/g, ' ').trim())
            .filter(Boolean);
        return `${MARK}${joinMathTokens(tokens)}${MARK}`;
    }).replace(MARK_EDGE, ' ');
}
/** A line that is one formula token. A claim number ("12.", "12 .") is not one. */
function isMathToken(line) {
    return line.length > 0 && line.length <= MATH_TOKEN_MAX_CHARS && !/\s/.test(line) && !/^\d+\s*[.)]$/.test(line);
}
/**
 * Join each run of formula token lines (see the file header) into one inline
 * string, and put it at the end of the text line before it. No line starts
 * with formula text after this, so a formula that starts with a number is not
 * read as the start of a claim. Text without such a run comes back as it is.
 */
export function inlineMathRuns(text) {
    if (!text.includes('\n'))
        return text;
    const lines = text.split(/\r?\n/);
    const out = [];
    let changed = false;
    let i = 0;
    while (i < lines.length) {
        if (!isMathToken(lines[i].trim())) {
            out.push(lines[i]);
            i++;
            continue;
        }
        // A candidate run: token lines, and the blank lines between them.
        const tokens = [];
        let end = i;
        for (let j = i; j < lines.length; j++) {
            const line = lines[j].trim();
            if (line === '')
                continue;
            if (!isMathToken(line))
                break;
            tokens.push(line);
            end = j + 1;
        }
        if (tokens.length < MATH_RUN_MIN_TOKENS || !tokens.some((token) => token.length <= 2)) {
            out.push(...lines.slice(i, end));
            i = end;
            continue;
        }
        const formula = joinMathTokens(tokens);
        // The text line before the run, with the blank lines before the formula removed.
        while (out.length > 0 && out[out.length - 1].trim() === '')
            out.pop();
        if (out.length > 0) {
            out[out.length - 1] = `${out[out.length - 1].trimEnd()} ${formula}`;
        }
        else {
            out.push(formula);
        }
        changed = true;
        i = end;
    }
    return changed ? out.join('\n') : text;
}
/** Both steps, for claim text from a source that can have either form. */
export function inlineMath(text) {
    return inlineMathRuns(inlineMathMarkup(text));
}
//# sourceMappingURL=math-text.js.map