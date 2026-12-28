import React from 'react';
import { ArrowRight, BookOpen, Grid3X3, Table2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LabShell } from '../components/LabShell';

export const LabHubPage: React.FC = () => {
  const { navigate } = useApp();

  const modules = [
    {
      title: 'Caesar Cipher',
      route: '/lab/caesar' as const,
      icon: BookOpen,
      classification: 'Monoalphabetic Substitution',
      keySpace: '25 non-trivial shifts',
      description:
        'Shifts each alphabetical letter by a fixed integer modulo 26. Demonstrates why small key spaces and preserved letter frequencies are vulnerable to brute-force and frequency analysis.',
    },
    {
      title: 'Playfair Cipher',
      route: '/lab/playfair' as const,
      icon: Grid3X3,
      classification: 'Digraph Substitution (5×5 Grid)',
      keySpace: 'Keyword-ordered 25-letter matrix',
      description:
        'Encrypts pairs of letters (digraphs) using row, column, and rectangle geometry on a 5×5 matrix. Flattens single-letter frequencies but remains vulnerable to digraph frequency attacks.',
    },
    {
      title: 'Vigenère Cipher',
      route: '/lab/vigenere' as const,
      icon: Table2,
      classification: 'Polyalphabetic Substitution',
      keySpace: 'Repeating keyword stream',
      description:
        'Applies a repeating keyword via the 26×26 Tabula Recta so identical plaintext letters map to different ciphertext letters, until defeated by Kasiski examination.',
    },
  ];

  return (
    <LabShell title="Cryptography Learning Lab">
      <div className="space-y-8">
        <div className="max-w-3xl">
          <h2 className="font-display font-semibold text-xl sm:text-2xl text-slate-900 dark:text-slate-100">
            Interactive Classical Cipher Sandbox
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Explore how historical encryption algorithms transform plaintext step by step, inspect
            their mathematical rules, and compare their structural weaknesses against modern
            authenticated cryptography.
          </p>
        </div>

        {/* 3 Cipher Modules */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {modules.map((mod) => {
            const Icon = mod.icon;
            return (
              <div
                key={mod.route}
                className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 p-5 flex flex-col justify-between gap-5 shadow-xs dark:shadow-none"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <Icon className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                    <span className="text-xs text-slate-500 dark:text-slate-400">{mod.classification}</span>
                  </div>
                  <h3 className="font-display font-semibold text-lg text-slate-900 dark:text-slate-100">
                    {mod.title}
                  </h3>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{mod.description}</p>
                  <p className="mt-3 text-xs font-mono text-slate-700 dark:text-slate-300">
                    Key structure: {mod.keySpace}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => navigate(mod.route)}
                  className="w-full py-2 px-3.5 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-[#141d33] dark:hover:bg-[#17261d] border border-slate-200 dark:border-slate-700/80 text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center justify-between transition-colors"
                >
                  <span>Open {mod.title} Tool</span>
                  <ArrowRight className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Comparison Table: Classical vs Modern */}
        <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 overflow-hidden shadow-xs dark:shadow-none">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/80">
            <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100">
              Classical Ciphers vs. CryptoChat Production Encryption
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-transparent">
                  <th className="py-3 px-5 font-medium">Property</th>
                  <th className="py-3 px-5 font-medium">Classical Ciphers (Lab)</th>
                  <th className="py-3 px-5 font-medium">AES-256-GCM + ECDH + HKDF (Chat)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70 text-slate-600 dark:text-slate-300">
                <tr>
                  <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-200">Operating Unit</td>
                  <td className="py-3 px-5">26-letter alphabet characters or digraphs</td>
                  <td className="py-3 px-5">Arbitrary UTF-8 bytes &amp; binary blocks</td>
                </tr>
                <tr>
                  <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-200">Key Space</td>
                  <td className="py-3 px-5 tabular-nums">25 shifts to short keyword strings</td>
                  <td className="py-3 px-5 tabular-nums">256-bit HKDF-derived symmetric keys</td>
                </tr>
                <tr>
                  <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-200">Integrity &amp; Auth</td>
                  <td className="py-3 px-5">None (ciphertext can be altered undetected)</td>
                  <td className="py-3 px-5">GCM tag (IV-bound AAD) + ECDSA P-256 over IV || Ciphertext</td>
                </tr>
                <tr>
                  <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-200">Intended Use</td>
                  <td className="py-3 px-5 text-amber-700 dark:text-amber-300">Historical study &amp; cryptanalysis practice</td>
                  <td className="py-3 px-5 text-emerald-700 dark:text-emerald-400">Confidential real-world communication</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </LabShell>
  );
};
