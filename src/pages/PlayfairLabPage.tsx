import React, { useMemo, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { LabShell } from '../components/LabShell';
import { runPlayfairCipher } from '../lib/classicalCiphers';

const EXAMPLES = [
  { label: 'Classic MONARCHY', text: 'INSTRUMENTS', keyword: 'MONARCHY', mode: 'encrypt' as const },
  { label: 'Double Letter Rule', text: 'BALLOON', keyword: 'PLAYFAIR', mode: 'encrypt' as const },
  { label: 'Decrypt Sample', text: 'GATLMZCLRQXA', keyword: 'MONARCHY', mode: 'decrypt' as const },
];

export const PlayfairLabPage: React.FC = () => {
  const [keyword, setKeyword] = useState('MONARCHY');
  const [text, setText] = useState('HIDETHEGOLD');
  const [mode, setMode] = useState<'encrypt' | 'decrypt'>('encrypt');
  const [selectedStepIdx, setSelectedStepIdx] = useState(0);

  const result = useMemo(
    () => runPlayfairCipher(text, keyword, mode),
    [text, keyword, mode]
  );

  const activeStep = result.steps[selectedStepIdx] || result.steps[0] || null;

  return (
    <LabShell title="Playfair Cipher Tool">
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="font-display font-semibold text-xl text-slate-900 dark:text-slate-100">
              Playfair Digraph Cipher (5×5 Matrix)
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Combines <span className="font-mono text-slate-800 dark:text-slate-200">I/J</span> into one cell and
              encrypts letter pairs using Same Row, Same Column, or Rectangle rules.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => {
                  setKeyword(ex.keyword);
                  setText(ex.text);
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
          {/* Left: Controls & I/O */}
          <div className="lg:col-span-6 space-y-4">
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
                    setText(result.output.replace(/\s+/g, ''));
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
                <label htmlFor="pf-keyword" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Keyword (duplicates removed, J mapped to I)
                </label>
                <input
                  id="pf-keyword"
                  type="text"
                  value={keyword}
                  onChange={(e) => {
                    setKeyword(e.target.value);
                    setSelectedStepIdx(0);
                  }}
                  placeholder="MONARCHY"
                  className="w-full px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 font-mono text-sm text-slate-900 dark:text-slate-100 uppercase focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                />
              </div>
            </div>

            <div>
              <label htmlFor="pf-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {mode === 'encrypt' ? 'Plaintext Input' : 'Ciphertext Input'}
              </label>
              <textarea
                id="pf-input"
                rows={2}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setSelectedStepIdx(0);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-300 dark:border-slate-800 font-mono text-sm text-slate-900 dark:text-slate-100 uppercase focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
              />
            </div>

            <div>
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Prepared Digraph Pairs</p>
              <div className="p-3 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 flex flex-wrap gap-1.5 shadow-xs dark:shadow-none">
                {result.steps.length === 0 ? (
                  <span className="text-xs text-slate-500">Enter text to generate digraphs.</span>
                ) : (
                  result.steps.map((st, idx) => (
                    <button
                      key={st.index}
                      type="button"
                      onClick={() => setSelectedStepIdx(idx)}
                      className={`px-2.5 py-1 rounded font-mono text-xs border transition-colors ${
                        idx === selectedStepIdx
                          ? 'bg-amber-50 border-amber-500 text-amber-900 dark:bg-amber-500/20 dark:border-amber-400 dark:text-amber-200'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300 dark:bg-[#070b16] dark:border-slate-800 dark:text-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      {st.inputPair} → {st.outputPair}
                    </button>
                  ))
                )}
              </div>
            </div>

            <div>
              <label htmlFor="pf-output" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {mode === 'encrypt' ? 'Ciphertext Output' : 'Decrypted Output'}
              </label>
              <textarea
                id="pf-output"
                rows={2}
                readOnly
                value={result.output}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 font-mono text-sm text-amber-800 dark:text-amber-200 focus:outline-none"
              />
            </div>
          </div>

          {/* Right: 5x5 Matrix & Active Rule Explanation */}
          <div className="lg:col-span-6 space-y-4">
            <div className="p-5 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 space-y-4 shadow-xs dark:shadow-none">
              <div className="flex items-center justify-between text-xs">
                <h3 className="font-medium text-slate-900 dark:text-slate-200">5×5 Key Matrix</h3>
                <div className="flex items-center gap-3">
                  <span className="text-blue-700 dark:text-blue-300 font-medium">Input Pair</span>
                  <span className="text-amber-700 dark:text-amber-300 font-medium">Output Pair</span>
                </div>
              </div>

              <div className="grid grid-cols-5 gap-2 max-w-xs mx-auto">
                {result.matrix.map((row, rIdx) =>
                  row.map((letter, cIdx) => {
                    const isInput =
                      activeStep &&
                      ((activeStep.inA.row === rIdx && activeStep.inA.col === cIdx) ||
                        (activeStep.inB.row === rIdx && activeStep.inB.col === cIdx));
                    const isOutput =
                      activeStep &&
                      ((activeStep.outA.row === rIdx && activeStep.outA.col === cIdx) ||
                        (activeStep.outB.row === rIdx && activeStep.outB.col === cIdx));

                    return (
                      <div
                        key={`${rIdx}-${cIdx}`}
                        className={`aspect-square rounded-lg border flex flex-col items-center justify-center font-mono text-base font-semibold transition-colors ${
                          isInput && isOutput
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-900 dark:bg-emerald-500/20 dark:border-emerald-400 dark:text-emerald-200'
                            : isInput
                              ? 'bg-blue-50 border-blue-500 text-blue-900 dark:bg-blue-600/25 dark:border-blue-400 dark:text-blue-200'
                              : isOutput
                                ? 'bg-amber-50 border-amber-500 text-amber-900 dark:bg-amber-500/25 dark:border-amber-400 dark:text-amber-200'
                                : 'bg-slate-50 border-slate-200 text-slate-800 dark:bg-[#070b16] dark:border-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <span>{letter === 'I' ? 'I/J' : letter}</span>
                      </div>
                    );
                  })
                )}
              </div>

              {activeStep && (
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-slate-800 dark:text-slate-200 font-medium">
                      Digraph {activeStep.index + 1}: {activeStep.inputPair} → {activeStep.outputPair}
                    </span>
                    <span className="font-medium text-amber-700 dark:text-amber-300">{activeStep.rule} Rule</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">{activeStep.explanation}</p>
                </div>
              )}
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1.5 leading-relaxed shadow-xs dark:shadow-none">
              <p className="font-medium text-slate-900 dark:text-slate-200">Playfair Transformation Rules</p>
              <p>1. Identical letters in a pair are separated by inserting &apos;X&apos;.</p>
              <p>2. Same row: take the letter immediately to the right (left when decrypting).</p>
              <p>3. Same column: take the letter immediately below (above when decrypting).</p>
              <p>4. Rectangle: take the letter in the same row and the other letter&apos;s column.</p>
            </div>
          </div>
        </div>
      </div>
    </LabShell>
  );
};
