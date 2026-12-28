import React, { useMemo, useState } from 'react';
import { RotateCcw, ArrowLeftRight } from 'lucide-react';
import { LabShell } from '../components/LabShell';
import { ALPHABET, runCaesarCipher } from '../lib/classicalCiphers';

const EXAMPLES = [
  { label: 'Historical Shift 3', text: 'MEET AT THE LIBRARY COURTYARD', shift: 3, mode: 'encrypt' as const },
  { label: 'ROT13 Symmetry', text: 'CRYPTOGRAPHY LAB', shift: 13, mode: 'encrypt' as const },
  { label: 'Decrypt Example', text: 'KHOOR ZRUOG', shift: 3, mode: 'decrypt' as const },
];

export const CaesarLabPage: React.FC = () => {
  const [text, setText] = useState('SECURE MESSAGING LAB');
  const [shift, setShift] = useState(3);
  const [mode, setMode] = useState<'encrypt' | 'decrypt'>('encrypt');
  const [selectedStepIdx, setSelectedStepIdx] = useState<number>(0);

  const result = useMemo(() => runCaesarCipher(text, shift, mode), [text, shift, mode]);
  const letterSteps = useMemo(() => result.steps.filter((s) => s.isLetter), [result.steps]);
  const activeStep = letterSteps[selectedStepIdx] || letterSteps[0] || null;
  const maxFreq = Math.max(1, ...result.frequencies.map((f) => f.count));

  const effectiveShift = mode === 'encrypt' ? shift : (26 - shift) % 26;

  return (
    <LabShell title="Caesar Cipher Tool">
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="font-display font-semibold text-xl text-slate-900 dark:text-slate-100">
              Caesar Shift Cipher
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Formula: <span className="font-mono text-slate-800 dark:text-slate-200">Eₙ(x) = (x + n) mod 26</span> ·{' '}
              <span className="font-mono text-slate-800 dark:text-slate-200">Dₙ(y) = (y − n) mod 26</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => {
                  setText(ex.text);
                  setShift(ex.shift);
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

        {/* Controls & I/O Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Controls & Text I/O */}
          <div className="lg:col-span-6 space-y-4">
            <div className="p-4 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 space-y-4 shadow-xs dark:shadow-none">
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setMode('encrypt')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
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
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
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
                <div className="flex items-center justify-between text-xs mb-2">
                  <label htmlFor="caesar-shift" className="font-medium text-slate-700 dark:text-slate-300">
                    Shift Key (n): <span className="font-mono text-amber-700 dark:text-amber-300 tabular-nums font-semibold">{shift}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShift(3)}
                    className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset to 3
                  </button>
                </div>
                <input
                  id="caesar-shift"
                  type="range"
                  min={0}
                  max={25}
                  value={shift}
                  onChange={(e) => setShift(Number(e.target.value))}
                  className="w-full accent-amber-600 dark:accent-amber-400 cursor-pointer"
                />
              </div>
            </div>

            <div>
              <label htmlFor="caesar-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {mode === 'encrypt' ? 'Plaintext Input' : 'Ciphertext Input'}
              </label>
              <textarea
                id="caesar-input"
                rows={3}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setSelectedStepIdx(0);
                }}
                placeholder="Enter text to transform…"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-300 dark:border-slate-800 font-mono text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
              />
            </div>

            <div>
              <label htmlFor="caesar-output" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {mode === 'encrypt' ? 'Ciphertext Output' : 'Decrypted Plaintext'}
              </label>
              <textarea
                id="caesar-output"
                rows={3}
                readOnly
                value={result.output}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 font-mono text-sm text-amber-800 dark:text-amber-200 focus:outline-none"
              />
            </div>
          </div>

          {/* Right: Alphabet Mapping & Step Inspector */}
          <div className="lg:col-span-6 space-y-4">
            {/* Alphabet Strip */}
            <div className="p-4 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 space-y-3 shadow-xs dark:shadow-none">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Alphabet Substitution Map (Shift {shift})
                </h3>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {mode === 'encrypt' ? `+${shift}` : `−${shift}`} mod 26
                </span>
              </div>

              <div className="overflow-x-auto pb-1">
                <div className="grid grid-cols-13 gap-1 min-w-[420px]">
                  {ALPHABET.slice(0, 13)
                    .split('')
                    .map((ch, idx) => {
                      const mapped = ALPHABET[(idx + effectiveShift) % 26];
                      const highlighted = activeStep?.inputChar.toUpperCase() === ch;
                      return (
                        <div
                          key={ch}
                          className={`p-1.5 rounded text-center font-mono text-xs border ${
                            highlighted
                              ? 'bg-amber-50 border-amber-500 text-amber-900 dark:bg-amber-500/20 dark:border-amber-400 dark:text-amber-200'
                              : 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-[#070b16] dark:border-slate-800 dark:text-slate-300'
                          }`}
                        >
                          <div className="text-slate-500 dark:text-slate-400">{ch}</div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-600">↓</div>
                          <div className="font-semibold text-amber-700 dark:text-amber-300">{mapped}</div>
                        </div>
                      );
                    })}
                  {ALPHABET.slice(13)
                    .split('')
                    .map((ch, idx) => {
                      const realIdx = idx + 13;
                      const mapped = ALPHABET[(realIdx + effectiveShift) % 26];
                      const highlighted = activeStep?.inputChar.toUpperCase() === ch;
                      return (
                        <div
                          key={ch}
                          className={`p-1.5 rounded text-center font-mono text-xs border ${
                            highlighted
                              ? 'bg-amber-50 border-amber-500 text-amber-900 dark:bg-amber-500/20 dark:border-amber-400 dark:text-amber-200'
                              : 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-[#070b16] dark:border-slate-800 dark:text-slate-300'
                          }`}
                        >
                          <div className="text-slate-500 dark:text-slate-400">{ch}</div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-600">↓</div>
                          <div className="font-semibold text-amber-700 dark:text-amber-300">{mapped}</div>
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>

            {/* Step-by-Step Character Trace */}
            <div className="p-4 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 space-y-3 shadow-xs dark:shadow-none">
              <h3 className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Step-by-Step Modular Arithmetic (Click any letter)
              </h3>
              {letterSteps.length === 0 ? (
                <p className="text-xs text-slate-500">Enter alphabetical letters to inspect steps.</p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {letterSteps.slice(0, 32).map((step, idx) => (
                      <button
                        key={step.index}
                        type="button"
                        onClick={() => setSelectedStepIdx(idx)}
                        className={`px-2 py-1 rounded font-mono text-xs border transition-colors ${
                          idx === selectedStepIdx
                            ? 'bg-amber-50 border-amber-500 text-amber-900 dark:bg-amber-500/20 dark:border-amber-400 dark:text-amber-200'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300 dark:bg-[#070b16] dark:border-slate-800 dark:text-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        {step.inputChar}→{step.outputChar}
                      </button>
                    ))}
                  </div>
                  {activeStep && (
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-700 dark:text-slate-200 space-y-1">
                      <p>
                        Input: <span className="text-slate-900 dark:text-white font-semibold">{activeStep.inputChar}</span>{' '}
                        (index {activeStep.inputCode})
                      </p>
                      <p>Calculation: {activeStep.formula}</p>
                      <p>
                        Output:{' '}
                        <span className="text-amber-700 dark:text-amber-300 font-semibold">{activeStep.outputChar}</span>{' '}
                        (index {activeStep.outputCode})
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Letter Frequency Distribution */}
            <div className="p-4 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 space-y-3 shadow-xs dark:shadow-none">
              <h3 className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Output Letter Frequency (Vulnerability to Frequency Analysis)
              </h3>
              <div className="h-24 flex items-end gap-1">
                {result.frequencies.map((item) => (
                  <div key={item.letter} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                    <div
                      className="w-full rounded-t bg-amber-500/80 dark:bg-amber-500/70 transition-all"
                      style={{ height: `${Math.max(4, (item.count / maxFreq) * 72)}%`, opacity: item.count > 0 ? 1 : 0.15 }}
                      title={`${item.letter}: ${item.count}`}
                    />
                    <span className="text-[9px] font-mono text-slate-500 dark:text-slate-400">{item.letter}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </LabShell>
  );
};
