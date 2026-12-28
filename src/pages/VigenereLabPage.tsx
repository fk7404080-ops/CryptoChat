import React, { useMemo, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { LabShell } from '../components/LabShell';
import { ALPHABET, runVigenereCipher } from '../lib/classicalCiphers';

const EXAMPLES = [
  { label: 'Classic LEMON', text: 'ATTACKATDAWN', keyword: 'LEMON', mode: 'encrypt' as const },
  { label: 'Decrypt LEMON', text: 'LXFOPVEFRNHR', keyword: 'LEMON', mode: 'decrypt' as const },
  { label: 'Short Key Demo', text: 'CRYPTOCHAT LAB', keyword: 'CIPHER', mode: 'encrypt' as const },
];

export const VigenereLabPage: React.FC = () => {
  const [text, setText] = useState('ATTACKATDAWN');
  const [keyword, setKeyword] = useState('LEMON');
  const [mode, setMode] = useState<'encrypt' | 'decrypt'>('encrypt');
  const [selectedStepIdx, setSelectedStepIdx] = useState(0);

  const result = useMemo(() => runVigenereCipher(text, keyword, mode), [text, keyword, mode]);
  const letterSteps = useMemo(() => result.steps.filter((s) => s.isLetter), [result.steps]);
  const activeStep = letterSteps[selectedStepIdx] || letterSteps[0] || null;

  const activeRowIdx = activeStep?.shift ?? null;
  const activeColIdx =
    activeStep && typeof activeStep.inputCode === 'number'
      ? mode === 'encrypt'
        ? activeStep.inputCode
        : activeStep.outputCode ?? null
      : null;

  return (
    <LabShell title="Vigenère Cipher Tool">
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="font-display font-semibold text-xl text-slate-900 dark:text-slate-100">
              Vigenère Polyalphabetic Cipher
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Formula: <span className="font-mono text-slate-800 dark:text-slate-200">Cᵢ = (Pᵢ + Kᵢ) mod 26</span> ·{' '}
              Repeating key stream shifts each character independently.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => {
                  setText(ex.text);
                  setKeyword(ex.keyword);
                  setMode(ex.mode);
                  setSelectedStepIdx(0);
                }}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 dark:bg-[#0d1424] dark:hover:bg-[#141d33] border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                {ex.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Controls, Key Alignment & I/O */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-4 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 space-y-4 shadow-xs dark:shadow-none">
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setMode('encrypt')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                      mode === 'encrypt'
                        ? 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Encrypt
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('decrypt')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                      mode === 'decrypt'
                        ? 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Decrypt
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setText(result.output);
                    setMode((m) => (m === 'encrypt' ? 'decrypt' : 'encrypt'));
                    setSelectedStepIdx(0);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-xs text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 bg-slate-50 dark:bg-transparent"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  Swap I/O
                </button>
              </div>

              <div>
                <label htmlFor="vig-key" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Keyword (A–Z)
                </label>
                <input
                  id="vig-key"
                  type="text"
                  value={keyword}
                  onChange={(e) => {
                    setKeyword(e.target.value);
                    setSelectedStepIdx(0);
                  }}
                  placeholder="LEMON"
                  className="w-full px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 font-mono text-sm text-slate-900 dark:text-slate-100 uppercase focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                />
              </div>
            </div>

            <div>
              <label htmlFor="vig-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {mode === 'encrypt' ? 'Plaintext Input' : 'Ciphertext Input'}
              </label>
              <textarea
                id="vig-input"
                rows={2}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setSelectedStepIdx(0);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-300 dark:border-slate-800 font-mono text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
              />
            </div>

            <div>
              <label htmlFor="vig-output" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {mode === 'encrypt' ? 'Ciphertext Output' : 'Decrypted Plaintext'}
              </label>
              <textarea
                id="vig-output"
                rows={2}
                readOnly
                value={result.output}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 font-mono text-sm text-amber-800 dark:text-amber-200 focus:outline-none"
              />
            </div>

            {/* Key-stream alignment strip */}
            <div className="p-4 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 space-y-3 shadow-xs dark:shadow-none">
              <h3 className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Key Stream Alignment (Click a column to inspect in Tabula Recta)
              </h3>
              {letterSteps.length === 0 ? (
                <p className="text-xs text-slate-500">Enter letters to align key stream.</p>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {letterSteps.slice(0, 28).map((st, idx) => (
                    <button
                      key={st.index}
                      type="button"
                      onClick={() => setSelectedStepIdx(idx)}
                      className={`px-2 py-1.5 rounded border font-mono text-xs text-center transition-colors ${
                        idx === selectedStepIdx
                          ? 'bg-amber-50 border-amber-500 text-amber-900 dark:bg-amber-500/20 dark:border-amber-400 dark:text-amber-100'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300 dark:bg-[#070b16] dark:border-slate-800 dark:text-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="text-slate-700 dark:text-slate-300">{st.inputChar}</div>
                      <div className="text-[10px] text-blue-700 dark:text-blue-400">{st.keyChar}</div>
                      <div className="font-semibold text-amber-700 dark:text-amber-300">{st.outputChar}</div>
                    </button>
                  ))}
                </div>
              )}

              {activeStep && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-700 dark:text-slate-200 space-y-1">
                  <p>
                    Char: <span className="text-slate-900 dark:text-white font-semibold">{activeStep.inputChar}</span> ({activeStep.inputCode}) · Key:{' '}
                    <span className="text-blue-700 dark:text-blue-300 font-semibold">{activeStep.keyChar}</span> (shift {activeStep.shift})
                  </p>
                  <p>
                    Math: {activeStep.formula} → <span className="text-amber-700 dark:text-amber-300 font-semibold">{activeStep.outputChar}</span>
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Right: Interactive Tabula Recta */}
          <div className="lg:col-span-7 p-4 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 space-y-3 shadow-xs dark:shadow-none">
            <div className="flex items-center justify-between text-xs">
              <h3 className="font-medium text-slate-900 dark:text-slate-200">
                Tabula Recta (26×26 Vigenère Square)
              </h3>
              <span className="text-slate-500 dark:text-slate-400">
                Row = Key ({activeStep?.keyChar || '—'}) · Column = Plaintext (
                {activeColIdx !== null ? ALPHABET[activeColIdx] : '—'})
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="border-collapse font-mono text-[10px] leading-none mx-auto select-none">
                <thead>
                  <tr>
                    <th className="w-5 h-5 text-slate-500 border border-slate-200 dark:border-slate-800/60 bg-slate-100 dark:bg-[#070b16]">+</th>
                    {ALPHABET.split('').map((colChar, cIdx) => (
                      <th
                        key={colChar}
                        className={`w-5 h-5 border border-slate-200 dark:border-slate-800/60 text-center ${
                          activeColIdx === cIdx
                            ? 'bg-blue-100 text-blue-900 dark:bg-blue-600/30 dark:text-blue-200'
                            : 'bg-slate-100 text-slate-600 dark:bg-[#070b16] dark:text-slate-400'
                        }`}
                      >
                        {colChar}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ALPHABET.split('').map((rowChar, rIdx) => (
                    <tr key={rowChar}>
                      <th
                        className={`w-5 h-5 border border-slate-200 dark:border-slate-800/60 text-center ${
                          activeRowIdx === rIdx
                            ? 'bg-amber-100 text-amber-900 dark:bg-amber-500/25 dark:text-amber-200'
                            : 'bg-slate-100 text-slate-600 dark:bg-[#070b16] dark:text-slate-400'
                        }`}
                      >
                        {rowChar}
                      </th>
                      {ALPHABET.split('').map((_, cIdx) => {
                        const cellChar = ALPHABET[(rIdx + cIdx) % 26];
                        const isRow = activeRowIdx === rIdx;
                        const isCol = activeColIdx === cIdx;
                        const isIntersection = isRow && isCol;
                        return (
                          <td
                            key={cIdx}
                            className={`w-5 h-5 border border-slate-200/80 dark:border-slate-800/40 text-center ${
                              isIntersection
                                ? 'bg-amber-500 text-slate-950 font-bold'
                                : isRow || isCol
                                  ? 'bg-amber-50 text-slate-900 dark:bg-slate-800/70 dark:text-slate-100'
                                  : 'text-slate-500 dark:text-slate-500'
                            }`}
                          >
                            {cellChar}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </LabShell>
  );
};
