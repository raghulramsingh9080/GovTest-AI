import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Play,
  SlidersHorizontal,
  Building2,
} from 'lucide-react';
import { api, formatShortTime } from '../lib/api';
import type { DemoApplication, DemoDefectConfig, DemoPayment } from '../shared/types';

interface DemoPortalViewProps {
  onRunRetest: () => Promise<void>;
}

type PortalTab = 'home' | 'register' | 'certificate' | 'status' | 'contact' | 'payment';

interface ContactDirectory {
  office: string;
  email: string;
  phone: string;
  hours: string;
  address: string;
  latencyMs: number;
}

const DEFECT_TOGGLES: Array<{
  key: keyof Omit<DemoDefectConfig, 'updated_at'>;
  label: string;
  desc: string;
}> = [
  { key: 'broken_nav_link', label: 'Broken navigation link (404)', desc: 'Legacy Birth Certificate link returns HTTP 404' },
  { key: 'invalid_email_accepted', label: 'Accept invalid email', desc: 'Registration accepts malformed email addresses' },
  { key: 'missing_mandatory_validation', label: 'Missing mandatory fields', desc: 'Allows submitting empty certificate fields' },
  { key: 'failed_submission_500', label: 'Submission error (500)', desc: 'Certificate POST throws server error 500' },
  { key: 'simulated_payment_failure', label: 'Payment failure (502)', desc: 'Sandbox payment gateway returns HTTP 502' },
  { key: 'slow_contact_page', label: 'Slow contact page (2.5s+)', desc: 'Adds genuine backend latency exceeding SLA' },
  { key: 'mobile_overflow_defect', label: 'Mobile overflow layout', desc: 'Flags 390px horizontal overflow on status table' },
];

async function fetchJsonSafe(
  url: string,
  init?: RequestInit
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const res = await fetch(url, init);
  const text = await res.text();
  let parsed: unknown = {};
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { message: text.slice(0, 160) };
    }
  }
  const data =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : { _raw: parsed };
  return { ok: res.ok, status: res.status, data };
}

function getErrText(data: Record<string, unknown>, fallback: string): string {
  if (typeof data.message === 'string' && data.message.trim()) return data.message;
  if (typeof data.error === 'string' && data.error.trim()) return data.error;
  return fallback;
}

export function DemoPortalView({ onRunRetest }: DemoPortalViewProps) {
  const [tab, setTab] = useState<PortalTab>('home');
  const [config, setConfig] = useState<DemoDefectConfig | null>(null);
  const [loadingInit, setLoadingInit] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [controlFeedback, setControlFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [retesting, setRetesting] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [heroError, setHeroError] = useState(false);

  // Home link test feedback
  const [testingLink, setTestingLink] = useState(false);
  const [linkResult, setLinkResult] = useState<{ ok: boolean; text: string } | null>(null);

  // Registration form
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regBusy, setRegBusy] = useState(false);
  const [regFeedback, setRegFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Certificate application form
  const [appName, setAppName] = useState('');
  const [appEmail, setAppEmail] = useState('');
  const [appType, setAppType] = useState('Birth Certificate');
  const [appPurpose, setAppPurpose] = useState('');
  const [appBusy, setAppBusy] = useState(false);
  const [appFeedback, setAppFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Status checker
  const [searchId, setSearchId] = useState('APP-2026-1041');
  const [applications, setApplications] = useState<DemoApplication[]>([]);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupResult, setLookupResult] = useState<DemoApplication | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  // Contact page
  const [contactInfo, setContactInfo] = useState<ContactDirectory | null>(null);
  const [loadingContact, setLoadingContact] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactReloadKey, setContactReloadKey] = useState(0);
  const [cName, setCName] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cMessage, setCMessage] = useState('');
  const [cBusy, setCBusy] = useState(false);
  const [cFeedback, setCFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Payment sandbox
  const [payTrackingId, setPayTrackingId] = useState('APP-2026-1043');
  const [payAmount, setPayAmount] = useState('25');
  const [payBusy, setPayBusy] = useState(false);
  const [payFeedback, setPayFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [payments, setPayments] = useState<DemoPayment[]>([]);

  const loadPortalData = useCallback(async () => {
    setLoadingInit(true);
    setInitError(null);
    try {
      const [cfg, apps, pays] = await Promise.all([
        api.getDemoConfig(),
        api.getDemoApplications(),
        api.getDemoPayments(),
      ]);
      setConfig(cfg);
      setApplications(Array.isArray(apps) ? apps : []);
      setPayments(Array.isArray(pays) ? pays : []);
    } catch (err) {
      setInitError(err instanceof Error ? err.message : 'Unable to load demo portal data.');
    } finally {
      setLoadingInit(false);
    }
  }, []);

  useEffect(() => {
    loadPortalData();
  }, [loadPortalData]);

  useEffect(() => {
    if (tab !== 'contact') return;
    let cancelled = false;
    setLoadingContact(true);
    setContactError(null);
    const t0 = performance.now();
    fetchJsonSafe('/api/demo-portal/contact-info')
      .then(({ ok, status, data }) => {
        if (cancelled) return;
        if (!ok) {
          setContactInfo(null);
          setContactError(getErrText(data, `Unable to load helpdesk directory (HTTP ${status}).`));
          return;
        }
        setContactInfo({
          office: String(data.office ?? 'CivicServices Public Helpdesk'),
          email: String(data.email ?? ''),
          phone: String(data.phone ?? ''),
          hours: String(data.hours ?? ''),
          address: String(data.address ?? ''),
          latencyMs: Math.round(performance.now() - t0),
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setContactInfo(null);
        setContactError(err instanceof Error ? err.message : 'Network error loading helpdesk directory.');
      })
      .finally(() => {
        if (!cancelled) setLoadingContact(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, contactReloadKey]);

  async function toggleDefect(key: keyof Omit<DemoDefectConfig, 'updated_at'>) {
    if (!config || savingKey !== null) return;
    setSavingKey(key);
    setControlFeedback(null);
    try {
      const updated = await api.updateDemoConfig({ [key]: !config[key] });
      setConfig(updated);
    } catch (err) {
      setControlFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to update defect switch.',
      });
    } finally {
      setSavingKey(null);
    }
  }

  async function handleBulkToggle(enabled: boolean) {
    if (savingKey !== null) return;
    setSavingKey('all');
    setControlFeedback(null);
    try {
      const updated = await api.updateDemoConfig({
        broken_nav_link: enabled,
        invalid_email_accepted: enabled,
        missing_mandatory_validation: enabled,
        failed_submission_500: enabled,
        simulated_payment_failure: enabled,
        slow_contact_page: enabled,
        mobile_overflow_defect: enabled,
      });
      setConfig(updated);
      setControlFeedback({
        ok: true,
        text: enabled
          ? 'All intentional defects enabled for sandbox testing.'
          : 'All intentional defects marked fixed. Run Retest Portal to verify.',
      });
    } catch (err) {
      setControlFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to update demo portal switches.',
      });
    } finally {
      setSavingKey(null);
    }
  }

  async function handleRetestClick() {
    setRetesting(true);
    setControlFeedback(null);
    try {
      await onRunRetest();
      const [cfg, apps, pays] = await Promise.all([
        api.getDemoConfig(),
        api.getDemoApplications(),
        api.getDemoPayments(),
      ]);
      setConfig(cfg);
      setApplications(Array.isArray(apps) ? apps : []);
      setPayments(Array.isArray(pays) ? pays : []);
    } catch (err) {
      setControlFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to retest the demo portal.',
      });
    } finally {
      setRetesting(false);
    }
  }

  async function testLegacyLink() {
    setTestingLink(true);
    setLinkResult(null);
    try {
      const { ok, status, data } = await fetchJsonSafe(
        '/api/demo-portal/services/birth-certificate-legacy'
      );
      if (!ok) {
        setLinkResult({
          ok: false,
          text: `HTTP ${status} — ${getErrText(data, 'Legacy link returned an error.')}`,
        });
      } else {
        setLinkResult({
          ok: true,
          text: `HTTP 200 — ${getErrText(data, 'Route resolved cleanly.')}`,
        });
      }
    } catch (err) {
      setLinkResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to reach the legacy service endpoint.',
      });
    } finally {
      setTestingLink(false);
    }
  }

  async function submitRegistration(e: React.FormEvent) {
    e.preventDefault();
    setRegBusy(true);
    setRegFeedback(null);
    try {
      const { ok, data } = await fetchJsonSafe('/api/demo-portal/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: regName.trim(),
          email: regEmail.trim(),
          phone: regPhone.trim(),
          address: regAddress.trim(),
        }),
      });
      if (!ok) {
        setRegFeedback({ ok: false, text: getErrText(data, 'Registration failed.') });
      } else {
        const notice = typeof data.validation_notice === 'string' ? data.validation_notice : '';
        const citizenId = String(data.citizen_id ?? 'new profile');
        setRegFeedback({
          ok: true,
          text: notice
            ? `Registered as ${citizenId}. ${notice}`
            : `Registered successfully as ${citizenId}.`,
        });
        setRegName('');
        setRegEmail('');
        setRegPhone('');
        setRegAddress('');
      }
    } catch (err) {
      setRegFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Network error submitting registration.',
      });
    } finally {
      setRegBusy(false);
    }
  }

  async function submitCertificate(e: React.FormEvent) {
    e.preventDefault();
    setAppBusy(true);
    setAppFeedback(null);
    try {
      const { ok, status, data } = await fetchJsonSafe('/api/demo-portal/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          citizen_name: appName.trim(),
          email: appEmail.trim(),
          certificate_type: appType,
          purpose: appPurpose.trim(),
        }),
      });
      if (!ok) {
        setAppFeedback({
          ok: false,
          text: `HTTP ${status}: ${getErrText(data, 'Application submission failed.')}`,
        });
      } else {
        const trackingId = String(data.tracking_id ?? '');
        setAppFeedback({
          ok: true,
          text: trackingId
            ? `Application submitted. Tracking ID: ${trackingId}`
            : 'Application submitted.',
        });
        if (trackingId) {
          setPayTrackingId(trackingId);
          setSearchId(trackingId);
        }
        setAppName('');
        setAppEmail('');
        setAppPurpose('');
        try {
          const refreshed = await api.getDemoApplications();
          setApplications(Array.isArray(refreshed) ? refreshed : []);
        } catch {
          // Non-fatal refresh error; submission succeeded
        }
      }
    } catch (err) {
      setAppFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Network error submitting certificate application.',
      });
    } finally {
      setAppBusy(false);
    }
  }

  async function runStatusLookup(rawId: string) {
    const trimmed = rawId.trim();
    setLookupError(null);
    setLookupResult(null);
    if (!trimmed) {
      setLookupError('Please enter an application tracking ID (for example, APP-2026-1041).');
      return;
    }
    setLookupBusy(true);
    try {
      const { ok, data } = await fetchJsonSafe(
        `/api/demo-portal/applications/${encodeURIComponent(trimmed)}`
      );
      if (!ok) {
        setLookupError(getErrText(data, 'Application not found.'));
      } else if (!data.tracking_id) {
        setLookupError('Unexpected response while looking up application.');
      } else {
        setLookupResult(data as unknown as DemoApplication);
      }
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Network error checking application status.');
    } finally {
      setLookupBusy(false);
    }
  }

  async function handleStatusLookup(e: React.FormEvent) {
    e.preventDefault();
    await runStatusLookup(searchId);
  }

  async function submitContact(e: React.FormEvent) {
    e.preventDefault();
    setCFeedback(null);
    const trimmedName = cName.trim();
    const trimmedEmail = cEmail.trim();
    const trimmedMessage = cMessage.trim();
    if (!trimmedName || !trimmedEmail || !trimmedMessage) {
      setCFeedback({ ok: false, text: 'Name, email, and message are required.' });
      return;
    }
    setCBusy(true);
    try {
      const { ok, data } = await fetchJsonSafe('/api/demo-portal/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: trimmedName,
          email: trimmedEmail,
          message: trimmedMessage,
        }),
      });
      if (!ok) {
        setCFeedback({ ok: false, text: getErrText(data, 'Failed to submit inquiry.') });
      } else {
        setCFeedback({ ok: true, text: getErrText(data, 'Inquiry submitted.') });
        setCName('');
        setCEmail('');
        setCMessage('');
      }
    } catch (err) {
      setCFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Network error sending inquiry.',
      });
    } finally {
      setCBusy(false);
    }
  }

  async function submitPayment(e: React.FormEvent) {
    e.preventDefault();
    setPayFeedback(null);
    const trimmedId = payTrackingId.trim();
    const numericAmount = Number(payAmount);
    if (!trimmedId) {
      setPayFeedback({ ok: false, text: 'Please enter a tracking ID for the sandbox payment.' });
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setPayFeedback({ ok: false, text: 'Please enter a valid fee amount greater than $0.' });
      return;
    }
    setPayBusy(true);
    try {
      const { ok, status, data } = await fetchJsonSafe('/api/demo-portal/payments/charge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tracking_id: trimmedId,
          amount: numericAmount,
          method: 'Sandbox Card',
        }),
      });
      if (!ok) {
        setPayFeedback({
          ok: false,
          text: `HTTP ${status}: ${getErrText(data, 'Sandbox payment failed.')}`,
        });
      } else {
        setPayFeedback({
          ok: true,
          text: `Sandbox payment settled. Receipt ID: ${String(data.receipt_id ?? '')}`,
        });
        try {
          const [pays, apps] = await Promise.all([
            api.getDemoPayments(),
            api.getDemoApplications(),
          ]);
          setPayments(Array.isArray(pays) ? pays : []);
          setApplications(Array.isArray(apps) ? apps : []);
        } catch {
          // Non-fatal refresh error; payment succeeded
        }
      }
    } catch (err) {
      setPayFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Network error processing sandbox payment.',
      });
    } finally {
      setPayBusy(false);
    }
  }

  const safeApplications = Array.isArray(applications) ? applications : [];
  const safePayments = Array.isArray(payments) ? payments : [];
  const activeDefectCount = config
    ? DEFECT_TOGGLES.filter((t) => config[t.key]).length
    : 0;

  return (
    <div className="space-y-6">
      {/* Sandbox Banner & Defect Toggle Bar */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Sandbox Testing Target — CivicServices Demo Portal
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {loadingInit
                ? 'Loading sandbox configuration...'
                : initError
                  ? 'Unable to read sandbox configuration'
                  : `${activeDefectCount} of ${DEFECT_TOGGLES.length} intentional defects currently enabled · No real citizen data or payments processed`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowControls((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {showControls ? 'Hide Bug Switches' : 'Show Bug Switches'}
            </button>
            <button
              onClick={handleRetestClick}
              disabled={retesting || loadingInit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              {retesting ? 'Testing...' : 'Retest Portal'}
            </button>
          </div>
        </div>

        {initError && (
          <div className="px-5 py-3 bg-red-50 border-b border-red-200 flex flex-wrap items-center justify-between gap-3 text-xs text-red-800">
            <span>{initError}</span>
            <button
              type="button"
              onClick={loadPortalData}
              className="px-2.5 py-1 bg-white border border-red-200 rounded font-medium hover:bg-red-100 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {controlFeedback && (
          <div
            className={`px-5 py-2.5 border-b text-xs flex items-center gap-2 ${
              controlFeedback.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {controlFeedback.ok ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{controlFeedback.text}</span>
          </div>
        )}

        {showControls && config && (
          <div className="p-5 bg-slate-50 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600">
                Toggle defects below to simulate bugs or fixes, then click{' '}
                <span className="font-medium text-slate-900">Retest Portal</span> to watch GovTest AI automatically update defect statuses.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleBulkToggle(true)}
                  disabled={savingKey !== null}
                  className="px-2.5 py-1 text-xs font-medium text-red-700 bg-white border border-red-200 rounded hover:bg-red-50 cursor-pointer disabled:opacity-50"
                >
                  Enable All Bugs
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkToggle(false)}
                  disabled={savingKey !== null}
                  className="px-2.5 py-1 text-xs font-medium text-emerald-700 bg-white border border-emerald-200 rounded hover:bg-emerald-50 cursor-pointer disabled:opacity-50"
                >
                  Fix All Bugs
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {DEFECT_TOGGLES.map((t) => {
                const isBuggy = config[t.key];
                return (
                  <button
                    key={t.key}
                    type="button"
                    disabled={savingKey !== null}
                    onClick={() => toggleDefect(t.key)}
                    className={`text-left p-3 rounded-md border transition-colors cursor-pointer disabled:opacity-60 ${
                      isBuggy
                        ? 'bg-red-50/70 border-red-200 hover:bg-red-50'
                        : 'bg-white border-emerald-200 hover:bg-emerald-50/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">{t.label}</span>
                      <span
                        className={`text-[11px] font-mono font-semibold ${
                          isBuggy ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {savingKey === t.key ? 'SAVING' : isBuggy ? 'BUG ON' : 'FIXED'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1">{t.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Embedded Government Website Frame */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {/* Civic Portal Header */}
        <div className="bg-slate-900 text-white px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-blue-300" />
            <span className="text-sm font-semibold tracking-tight whitespace-nowrap">
              CivicServices Portal
            </span>
          </div>
          <nav className="flex flex-wrap items-center gap-5 text-xs font-medium text-slate-200">
            {[
              { id: 'home', label: 'Services' },
              { id: 'register', label: 'Registration' },
              { id: 'certificate', label: 'Certificates' },
              { id: 'status', label: 'Track Status' },
              { id: 'contact', label: 'Contact' },
              { id: 'payment', label: 'Sandbox Payment' },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id as PortalTab)}
                className={`pb-0.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  tab === item.id
                    ? 'text-white border-blue-400'
                    : 'border-transparent hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>

        {/* Portal Tab Content */}
        <div>
          {tab === 'home' && (
            <div>
              <div className="relative h-56 sm:h-64 bg-slate-800 overflow-hidden">
                {!heroError ? (
                  <img
                    src="/src/assets/images/civic_portal_hero_1798264553634.jpg"
                    alt="Civic municipal public services building"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-slate-800 flex items-center justify-center">
                    <Building2 className="w-12 h-12 text-slate-500" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-900/45 to-transparent flex items-end">
                  <div className="p-6 sm:p-8 max-w-2xl">
                    <h3 className="text-xl sm:text-2xl font-bold text-white leading-tight">
                      Online Citizen Services & Certificates
                    </h3>
                    <p className="text-sm text-slate-200 mt-1.5">
                      Register as a resident, request civil certificates, track application progress, and test sandbox fee payments.
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-6 space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[
                    {
                      title: 'Citizen Registration',
                      desc: 'Create a sandbox citizen profile with email and contact verification.',
                      action: 'Open Registration',
                      target: 'register' as PortalTab,
                    },
                    {
                      title: 'Certificate Application',
                      desc: 'Apply for birth, residency, or income certificates with instant tracking IDs.',
                      action: 'Apply Now',
                      target: 'certificate' as PortalTab,
                    },
                    {
                      title: 'Application Status & Fees',
                      desc: 'Check live application status from SQLite and process mock fee receipts.',
                      action: 'Check Status',
                      target: 'status' as PortalTab,
                    },
                  ].map((card) => (
                    <div key={card.title} className="border border-slate-200 rounded-md p-4 flex flex-col justify-between">
                      <div>
                        <h4 className="text-sm font-semibold text-slate-900">{card.title}</h4>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">{card.desc}</p>
                      </div>
                      <button
                        onClick={() => setTab(card.target)}
                        className="mt-4 text-xs font-medium text-blue-700 hover:underline w-fit cursor-pointer"
                      >
                        {card.action}
                      </button>
                    </div>
                  ))}
                </div>

                {/* Intentional Broken Link Section */}
                <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-700">Legacy Service Shortcut</p>
                    <p className="text-xs text-slate-500">
                      Test the navigation link monitored by GovTest AI Link Checker.
                    </p>
                  </div>
                  <button
                    onClick={testLegacyLink}
                    disabled={testingLink}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    {testingLink ? 'Checking Link...' : 'Open Birth Certificate (Legacy Link)'}
                  </button>
                </div>
                {linkResult && (
                  <div
                    className={`flex items-center gap-2 text-xs p-3 rounded-md border ${
                      linkResult.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    {linkResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{linkResult.text}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'register' && (
            <form onSubmit={submitRegistration} className="p-6 max-w-xl space-y-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Citizen Registration</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Try submitting an invalid email like <span className="font-mono">abc-no-domain</span> to observe the email validation defect.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    placeholder="Test Citizen"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    required
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    placeholder="555-0190"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                <input
                  type="text"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  placeholder="citizen@example.org"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                <input
                  value={regAddress}
                  onChange={(e) => setRegAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  placeholder="100 Municipal Blvd"
                />
              </div>
              <button
                type="submit"
                disabled={regBusy}
                className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                {regBusy ? 'Registering...' : 'Register Profile'}
              </button>
              {regFeedback && (
                <p
                  className={`text-xs p-3 rounded-md border ${
                    regFeedback.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {regFeedback.text}
                </p>
              )}
            </form>
          )}

          {tab === 'certificate' && (
            <form onSubmit={submitCertificate} className="p-6 max-w-xl space-y-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Certificate Application</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Demonstrates mandatory field validation and server-side submission failure (HTTP 500) checks.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Applicant Name</label>
                <input
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  placeholder="Leave blank to test mandatory validation"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input
                  value={appEmail}
                  onChange={(e) => setAppEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  placeholder="applicant@example.org"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Certificate Type</label>
                <select
                  value={appType}
                  onChange={(e) => setAppType(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="Birth Certificate">Birth Certificate</option>
                  <option value="Residency Certificate">Residency Certificate</option>
                  <option value="Income Certificate">Income Certificate</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Purpose</label>
                <input
                  value={appPurpose}
                  onChange={(e) => setAppPurpose(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  placeholder="e.g. Passport verification"
                />
              </div>
              <button
                type="submit"
                disabled={appBusy}
                className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                {appBusy ? 'Submitting...' : 'Submit Application'}
              </button>
              {appFeedback && (
                <p
                  className={`text-xs p-3 rounded-md border ${
                    appFeedback.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {appFeedback.text}
                </p>
              )}
            </form>
          )}

          {tab === 'status' && (
            <div className="p-6 space-y-5">
              <form onSubmit={handleStatusLookup} className="flex flex-wrap items-end gap-3 max-w-lg">
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Application Tracking ID
                  </label>
                  <input
                    value={searchId}
                    onChange={(e) => setSearchId(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                    placeholder="APP-2026-1041"
                  />
                </div>
                <button
                  type="submit"
                  disabled={lookupBusy}
                  className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                >
                  {lookupBusy ? 'Checking...' : 'Check Status'}
                </button>
              </form>

              {lookupError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-3 max-w-lg">
                  {lookupError}
                </p>
              )}
              {lookupResult && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-md max-w-lg text-sm space-y-1">
                  <div className="font-mono font-semibold text-slate-900">{lookupResult.tracking_id}</div>
                  <div className="text-slate-700">
                    {lookupResult.citizen_name} · {lookupResult.certificate_type}
                  </div>
                  <div className="text-xs text-slate-600">
                    Status: <span className="font-semibold text-slate-900">{lookupResult.status}</span> · Payment:{' '}
                    <span className="font-semibold text-slate-900">{lookupResult.payment_status}</span>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto border-t border-slate-200 pt-4">
                <h4 className="text-xs font-semibold text-slate-600 mb-2">Recent Applications in SQLite</h4>
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-600">
                      <th className="py-2 pr-4">Tracking ID</th>
                      <th className="py-2 px-3">Applicant</th>
                      <th className="py-2 px-3">Certificate</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 pl-3 text-right">Payment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {safeApplications.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-4 text-slate-500">
                          No applications recorded yet.
                        </td>
                      </tr>
                    ) : (
                      safeApplications.map((a) => (
                        <tr key={a.id}>
                          <td className="py-2.5 pr-4 font-mono tabular-nums font-medium">
                            <button
                              type="button"
                              onClick={() => {
                                setSearchId(a.tracking_id);
                                runStatusLookup(a.tracking_id);
                              }}
                              className="text-blue-700 hover:underline cursor-pointer"
                            >
                              {a.tracking_id}
                            </button>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">{a.citizen_name}</td>
                          <td className="py-2.5 px-3 text-slate-600">{a.certificate_type}</td>
                          <td className="py-2.5 px-3 text-slate-800 font-medium">{a.status}</td>
                          <td className="py-2.5 pl-3 text-right text-slate-600">{a.payment_status}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'contact' && (
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <h3 className="text-base font-semibold text-slate-900">Helpdesk Contact Information</h3>
                {loadingContact ? (
                  <p className="text-xs text-slate-500">
                    Loading directory from server (measuring response time)...
                  </p>
                ) : contactError ? (
                  <div className="p-4 bg-red-50 border border-red-200 rounded-md text-xs text-red-800 space-y-2">
                    <p>{contactError}</p>
                    <button
                      type="button"
                      onClick={() => setContactReloadKey((k) => k + 1)}
                      className="px-2.5 py-1 bg-white border border-red-200 rounded font-medium hover:bg-red-100 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                ) : contactInfo ? (
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-md text-xs space-y-2">
                    <p className="font-semibold text-slate-900 text-sm">{contactInfo.office}</p>
                    <p className="text-slate-700">Email: {contactInfo.email}</p>
                    <p className="text-slate-700">Phone: {contactInfo.phone}</p>
                    <p className="text-slate-700">Hours: {contactInfo.hours}</p>
                    <p className="text-slate-700">Address: {contactInfo.address}</p>
                    <p
                      className={`pt-2 border-t border-slate-200 font-mono tabular-nums font-semibold ${
                        contactInfo.latencyMs > 2000 ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      Measured load time: {contactInfo.latencyMs} ms{' '}
                      {contactInfo.latencyMs > 2000 ? '(Exceeds 2,000 ms SLA)' : '(Within SLA)'}
                    </p>
                  </div>
                ) : null}
              </div>

              <form onSubmit={submitContact} className="space-y-3">
                <h4 className="text-sm font-semibold text-slate-900">Send Inquiry</h4>
                <input
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="Your Name"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
                <input
                  required
                  type="email"
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  placeholder="Email Address"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
                <textarea
                  required
                  rows={3}
                  value={cMessage}
                  onChange={(e) => setCMessage(e.target.value)}
                  placeholder="Describe your question"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
                <button
                  type="submit"
                  disabled={cBusy}
                  className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                >
                  {cBusy ? 'Sending...' : 'Send Message'}
                </button>
                {cFeedback && (
                  <p className={`text-xs ${cFeedback.ok ? 'text-emerald-700' : 'text-red-700'}`}>
                    {cFeedback.text}
                  </p>
                )}
              </form>
            </div>
          )}

          {tab === 'payment' && (
            <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form onSubmit={submitPayment} className="space-y-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Sandbox Fee Payment</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Simulated gateway for automated QA testing only. No real card data or money is charged.
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tracking ID</label>
                  <input
                    required
                    value={payTrackingId}
                    onChange={(e) => setPayTrackingId(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Fee Amount ($)</label>
                  <input
                    required
                    type="number"
                    min={0.01}
                    step="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
                <button
                  type="submit"
                  disabled={payBusy}
                  className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                >
                  {payBusy ? 'Processing...' : 'Pay Fee (Sandbox)'}
                </button>
                {payFeedback && (
                  <p
                    className={`text-xs p-3 rounded-md border ${
                      payFeedback.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    {payFeedback.text}
                  </p>
                )}
              </form>

              <div>
                <h4 className="text-xs font-semibold text-slate-600 mb-2">Recent Sandbox Receipts</h4>
                <div className="border border-slate-200 rounded-md divide-y divide-slate-100">
                  {safePayments.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">No sandbox receipts recorded yet.</p>
                  ) : (
                    safePayments.map((p) => (
                      <div key={p.id} className="px-4 py-3 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-mono font-semibold text-slate-900">{p.receipt_id}</span>
                          <span className="text-slate-500"> · {p.tracking_id}</span>
                          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                            {formatShortTime(p.created_at)}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <div className="font-semibold text-slate-900">
                            ${Number.isFinite(Number(p.amount)) ? Number(p.amount).toFixed(2) : '0.00'}
                          </div>
                          <div className="text-emerald-700">{p.status}</div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
