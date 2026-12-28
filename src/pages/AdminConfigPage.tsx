import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Save, ShieldCheck, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AdminShell } from '../components/AdminShell';
import { SecurityConfig } from '../types';

export const AdminConfigPage: React.FC = () => {
  const { apiFetch, pushToast } = useApp();
  const [config, setConfig] = useState<SecurityConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ config: SecurityConfig }>('/api/admin/config');
      setConfig(res.config);
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to load security configuration',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [apiFetch, pushToast]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ config: SecurityConfig }>('/api/admin/config', {
        method: 'PUT',
        body: JSON.stringify(config),
      });
      setConfig(res.config);
      pushToast({
        variant: 'success',
        title: 'Security policy saved',
        description: 'Changes were recorded in the tamper-evident Admin Audit Log.',
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to save configuration',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell
      title="Security Configuration"
      actions={
        <button
          type="button"
          onClick={loadConfig}
          disabled={loading}
          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1424] hover:bg-slate-50 dark:hover:bg-[#141d33] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Reload</span>
        </button>
      }
    >
      <div className="max-w-3xl space-y-5">
        <div className="px-4 py-3 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
          <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Risk-based enforcement never auto-bans legitimate VPN users. Connections above the
            elevated or high thresholds are flagged for administrator review and additional
            verification while rate limits throttle automated abuse.
          </p>
        </div>

        {loading || !config ? (
          <div className="p-10 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
            <span>Loading security policy…</span>
          </div>
        ) : (
          <form
            onSubmit={handleSave}
            className="p-6 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 space-y-6"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label
                  htmlFor="cfg-elevated-threshold"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Elevated Risk Threshold (15–85)
                </label>
                <input
                  id="cfg-elevated-threshold"
                  type="number"
                  min={15}
                  max={85}
                  value={config.vpnElevatedRiskThreshold}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      vpnElevatedRiskThreshold: Number(e.target.value) || 40,
                    })
                  }
                  className="w-full px-3.5 py-2 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Connections at or above this score are flagged as Medium risk.
                </p>
              </div>

              <div>
                <label
                  htmlFor="cfg-high-threshold"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  High Risk Alert Threshold (40–100)
                </label>
                <input
                  id="cfg-high-threshold"
                  type="number"
                  min={40}
                  max={100}
                  value={config.highRiskAlertThreshold}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      highRiskAlertThreshold: Number(e.target.value) || 75,
                    })
                  }
                  className="w-full px-3.5 py-2 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Triggers high-severity alerts in Security Monitoring.
                </p>
              </div>

              <div>
                <label
                  htmlFor="cfg-rate-limit"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Auth Rate Limit (requests / 15 min)
                </label>
                <input
                  id="cfg-rate-limit"
                  type="number"
                  min={5}
                  max={200}
                  value={config.authRateLimitPer15m}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      authRateLimitPer15m: Number(e.target.value) || 25,
                    })
                  }
                  className="w-full px-3.5 py-2 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Maximum authentication requests per IP per 15-minute window.
                </p>
              </div>

              <div>
                <label
                  htmlFor="cfg-log-retention"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Login &amp; Event Log Retention (days)
                </label>
                <input
                  id="cfg-log-retention"
                  type="number"
                  min={7}
                  max={3650}
                  value={config.logRetentionDays}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      logRetentionDays: Number(e.target.value) || 90,
                    })
                  }
                  className="w-full px-3.5 py-2 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="cfg-audit-retention"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Admin Audit Log Retention (days)
                </label>
                <input
                  id="cfg-audit-retention"
                  type="number"
                  min={30}
                  max={3650}
                  value={config.auditRetentionDays}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      auditRetentionDays: Number(e.target.value) || 365,
                    })
                  }
                  className="w-full px-3.5 py-2 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.adminMfaRequired}
                  onChange={(e) =>
                    setConfig({ ...config, adminMfaRequired: e.target.checked })
                  }
                  className="w-4 h-4 mt-0.5 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  <strong className="font-medium text-slate-900 dark:text-slate-100">
                    Require MFA / 2-step verification for Administrator sign-ins
                  </strong>
                  <br />
                  Password sign-ins already require 2-step OTP verification by default.
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.allowRegistrationFromVpn}
                  onChange={(e) =>
                    setConfig({ ...config, allowRegistrationFromVpn: e.target.checked })
                  }
                  className="w-4 h-4 mt-0.5 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  <strong className="font-medium text-slate-900 dark:text-slate-100">
                    Allow account registration from VPN / Proxy / Tor networks (flag for review)
                  </strong>
                  <br />
                  Recommended: keeps privacy-conscious users welcome while logging elevated risk signals.
                </span>
              </label>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-2"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Save Security Policy</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </AdminShell>
  );
};
