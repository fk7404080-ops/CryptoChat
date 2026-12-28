export const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export interface CaesarStep {
  index: number;
  inputChar: string;
  outputChar: string;
  isLetter: boolean;
  inputCode?: number;
  outputCode?: number;
  formula?: string;
}

export interface PlayfairCoord {
  row: number;
  col: number;
  char: string;
}

export interface PlayfairStep {
  index: number;
  inputPair: string;
  outputPair: string;
  rule: 'Same Row' | 'Same Column' | 'Rectangle';
  explanation: string;
  inA: PlayfairCoord;
  inB: PlayfairCoord;
  outA: PlayfairCoord;
  outB: PlayfairCoord;
}

export interface VigenereStep {
  index: number;
  inputChar: string;
  keyChar: string | null;
  shift: number | null;
  outputChar: string;
  isLetter: boolean;
  inputCode?: number;
  outputCode?: number;
  formula?: string;
}

/**
 * Classical Caesar substitution cipher with step trace and frequency analysis.
 */
export class CaesarCipher {
  constructor(private readonly alphabet = ALPHABET) {}

  run(
    text: string,
    shift: number,
    mode: 'encrypt' | 'decrypt'
  ): { output: string; steps: CaesarStep[]; frequencies: { letter: string; count: number }[] } {
    const normalizedShift = ((shift % 26) + 26) % 26;
    const effectiveShift = mode === 'encrypt' ? normalizedShift : (26 - normalizedShift) % 26;

    const steps: CaesarStep[] = [];
    let output = '';
    const freqMap: Record<string, number> = {};
    for (const ch of this.alphabet) freqMap[ch] = 0;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const upper = ch.toUpperCase();
      const alphaIdx = this.alphabet.indexOf(upper);
      if (alphaIdx === -1) {
        output += ch;
        steps.push({ index: i, inputChar: ch, outputChar: ch, isLetter: false });
      } else {
        const shiftedIdx = (alphaIdx + effectiveShift) % 26;
        const outUpper = this.alphabet[shiftedIdx];
        const outChar = ch === ch.toLowerCase() ? outUpper.toLowerCase() : outUpper;
        output += outChar;
        freqMap[outUpper] += 1;

        const opSymbol = mode === 'encrypt' ? '+' : '−';
        steps.push({
          index: i,
          inputChar: ch,
          outputChar: outChar,
          isLetter: true,
          inputCode: alphaIdx,
          outputCode: shiftedIdx,
          formula: `(${alphaIdx} ${opSymbol} ${normalizedShift}) mod 26 = ${shiftedIdx}`,
        });
      }
    }

    const frequencies = this.alphabet.split('').map((letter) => ({
      letter,
      count: freqMap[letter],
    }));

    return { output, steps, frequencies };
  }
}

/**
 * Classical 5x5 Playfair digraph cipher.
 */
export class PlayfairCipher {
  private readonly playfairAlphabet = 'ABCDEFGHIKLMNOPQRSTUVWXYZ';

  buildMatrix(keyword: string): string[][] {
    const cleanKey = keyword
      .toUpperCase()
      .replace(/J/g, 'I')
      .replace(/[^A-Z]/g, '');
    const seen = new Set<string>();
    const letters: string[] = [];

    for (const ch of cleanKey) {
      if (!seen.has(ch)) {
        seen.add(ch);
        letters.push(ch);
      }
    }
    for (const ch of this.playfairAlphabet) {
      if (!seen.has(ch)) {
        seen.add(ch);
        letters.push(ch);
      }
    }

    const matrix: string[][] = [];
    for (let r = 0; r < 5; r++) {
      matrix.push(letters.slice(r * 5, r * 5 + 5));
    }
    return matrix;
  }

  private findInMatrix(matrix: string[][], target: string): PlayfairCoord {
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        if (matrix[r][c] === target) {
          return { row: r, col: c, char: target };
        }
      }
    }
    return { row: 0, col: 0, char: target };
  }

  prepareDigraphs(text: string, mode: 'encrypt' | 'decrypt'): string[] {
    const clean = text
      .toUpperCase()
      .replace(/J/g, 'I')
      .replace(/[^A-Z]/g, '');

    if (mode === 'decrypt') {
      const pairs: string[] = [];
      for (let i = 0; i < clean.length; i += 2) {
        pairs.push(clean[i] + (clean[i + 1] ?? 'X'));
      }
      return pairs;
    }

    const pairs: string[] = [];
    let i = 0;
    while (i < clean.length) {
      const first = clean[i];
      const second = clean[i + 1];
      if (!second) {
        pairs.push(first + 'X');
        i += 1;
      } else if (first === second) {
        pairs.push(first + (first === 'X' ? 'Q' : 'X'));
        i += 1;
      } else {
        pairs.push(first + second);
        i += 2;
      }
    }
    return pairs;
  }

  run(
    text: string,
    keyword: string,
    mode: 'encrypt' | 'decrypt'
  ): { matrix: string[][]; digraphs: string[]; output: string; steps: PlayfairStep[] } {
    const matrix = this.buildMatrix(keyword);
    const digraphs = this.prepareDigraphs(text, mode);
    const delta = mode === 'encrypt' ? 1 : 4;
    const steps: PlayfairStep[] = [];
    const outPairs: string[] = [];

    digraphs.forEach((pair, idx) => {
      const inA = this.findInMatrix(matrix, pair[0]);
      const inB = this.findInMatrix(matrix, pair[1]);
      let outA: PlayfairCoord;
      let outB: PlayfairCoord;
      let rule: PlayfairStep['rule'];
      let explanation: string;

      if (inA.row === inB.row) {
        rule = 'Same Row';
        const cA = (inA.col + delta) % 5;
        const cB = (inB.col + delta) % 5;
        outA = { row: inA.row, col: cA, char: matrix[inA.row][cA] };
        outB = { row: inB.row, col: cB, char: matrix[inB.row][cB] };
        explanation =
          mode === 'encrypt'
            ? `Row ${inA.row + 1}: shift right (${inA.char}→${outA.char}, ${inB.char}→${outB.char})`
            : `Row ${inA.row + 1}: shift left (${inA.char}→${outA.char}, ${inB.char}→${outB.char})`;
      } else if (inA.col === inB.col) {
        rule = 'Same Column';
        const rA = (inA.row + delta) % 5;
        const rB = (inB.row + delta) % 5;
        outA = { row: rA, col: inA.col, char: matrix[rA][inA.col] };
        outB = { row: rB, col: inB.col, char: matrix[rB][inB.col] };
        explanation =
          mode === 'encrypt'
            ? `Col ${inA.col + 1}: shift down (${inA.char}→${outA.char}, ${inB.char}→${outB.char})`
            : `Col ${inA.col + 1}: shift up (${inA.char}→${outA.char}, ${inB.char}→${outB.char})`;
      } else {
        rule = 'Rectangle';
        outA = { row: inA.row, col: inB.col, char: matrix[inA.row][inB.col] };
        outB = { row: inB.row, col: inA.col, char: matrix[inB.row][inA.col] };
        explanation = `Swap columns on rows ${inA.row + 1} & ${inB.row + 1} (${inA.char}→${outA.char}, ${inB.char}→${outB.char})`;
      }

      const outputPair = outA.char + outB.char;
      outPairs.push(outputPair);
      steps.push({ index: idx, inputPair: pair, outputPair, rule, explanation, inA, inB, outA, outB });
    });

    return { matrix, digraphs, output: outPairs.join(' '), steps };
  }
}

/**
 * Classical polyalphabetic Vigenere cipher.
 */
export class VigenereCipher {
  constructor(private readonly alphabet = ALPHABET) {}

  run(
    text: string,
    keyword: string,
    mode: 'encrypt' | 'decrypt'
  ): { output: string; sanitizedKey: string; steps: VigenereStep[] } {
    const sanitizedKey = keyword.toUpperCase().replace(/[^A-Z]/g, '') || 'KEY';
    const steps: VigenereStep[] = [];
    let output = '';
    let keyCursor = 0;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const upper = ch.toUpperCase();
      const pIdx = this.alphabet.indexOf(upper);
      if (pIdx === -1) {
        output += ch;
        steps.push({
          index: i,
          inputChar: ch,
          keyChar: null,
          shift: null,
          outputChar: ch,
          isLetter: false,
        });
      } else {
        const keyChar = sanitizedKey[keyCursor % sanitizedKey.length];
        const kIdx = this.alphabet.indexOf(keyChar);
        keyCursor += 1;

        const cIdx = mode === 'encrypt' ? (pIdx + kIdx) % 26 : (pIdx - kIdx + 26) % 26;
        const outUpper = this.alphabet[cIdx];
        const outChar = ch === ch.toLowerCase() ? outUpper.toLowerCase() : outUpper;
        output += outChar;

        const opSymbol = mode === 'encrypt' ? '+' : '−';
        steps.push({
          index: i,
          inputChar: ch,
          keyChar,
          shift: kIdx,
          outputChar: outChar,
          isLetter: true,
          inputCode: pIdx,
          outputCode: cIdx,
          formula: `(${pIdx} ${opSymbol} ${kIdx}) mod 26 = ${cIdx}`,
        });
      }
    }

    return { output, sanitizedKey, steps };
  }
}

export const caesarCipher = new CaesarCipher();
export const playfairCipher = new PlayfairCipher();
export const vigenereCipher = new VigenereCipher();

export const runCaesarCipher = (text: string, shift: number, mode: 'encrypt' | 'decrypt') =>
  caesarCipher.run(text, shift, mode);
export const buildPlayfairMatrix = (keyword: string) => playfairCipher.buildMatrix(keyword);
export const preparePlayfairDigraphs = (text: string, mode: 'encrypt' | 'decrypt') =>
  playfairCipher.prepareDigraphs(text, mode);
export const runPlayfairCipher = (text: string, keyword: string, mode: 'encrypt' | 'decrypt') =>
  playfairCipher.run(text, keyword, mode);
export const runVigenereCipher = (text: string, keyword: string, mode: 'encrypt' | 'decrypt') =>
  vigenereCipher.run(text, keyword, mode);
