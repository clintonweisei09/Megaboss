import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ShieldCheck, Sun, Moon, ArrowRight, Loader2, AlertCircle, Globe, ShieldAlert } from 'lucide-react';
import { WebsiteTrafficEye } from './WebsiteTrafficEye.tsx';
import type { SiteMetrics } from '../types/megamanager.ts';
import loginArchitecturalCanvas from '../assets/images/login_architectural_canvas_1796377328725.jpg';

export interface AuthGeoStatus {
  loading: boolean;
  clientIp?: string;
  countryCode?: string;
  region?: string;
  city?: string;
  isUsResident: boolean;
  reason?: string;
}

interface GoogleSignInButtonProps {
  onClick: () => void;
  loading?: boolean;
  disabled?: boolean;
  label?: string;
  fullWidth?: boolean;
}

export function GoogleSignInButton({
  onClick,
  loading = false,
  disabled = false,
  label = 'Continue with Google',
  fullWidth = false,
}: GoogleSignInButtonProps) {
  const isDisabled = loading || disabled;
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={isDisabled}
      whileHover={isDisabled ? undefined : { y: -1 }}
      whileTap={isDisabled ? undefined : { scale: 0.985 }}
      transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
      className={`group inline-flex items-center ${
        fullWidth ? 'w-full justify-between px-5 py-3.5 rounded-xl' : 'justify-center gap-3 px-5 py-2.5 rounded-lg'
      } border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm font-medium hover:border-indigo-500/70 dark:hover:border-indigo-400/70 hover:bg-slate-50 dark:hover:bg-slate-800/90 transition-all duration-150 shadow-xs disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-50 dark:focus-visible:ring-offset-slate-950`}
    >
      <span className="inline-flex items-center gap-3 min-w-0">
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-400 shrink-0" />
        ) : (
          <svg
            version="1.1"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 48 48"
            className="w-4 h-4 shrink-0"
            aria-hidden="true"
          >
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
          </svg>
        )}
        <span>{loading ? 'Connecting...' : label}</span>
      </span>
      {fullWidth && (
        <ArrowRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 group-hover:translate-x-0.5 transition-all duration-150 shrink-0" />
      )}
    </motion.button>
  );
}

interface AuthGateScreenProps {
  onSignIn: () => void;
  loading: boolean;
  error: string | null;
  geoStatus?: AuthGeoStatus;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  siteMetrics?: SiteMetrics;
}

export function AuthGateScreen({
  onSignIn,
  loading,
  error,
  geoStatus = { loading: false, isUsResident: true },
  theme = 'light',
  onToggleTheme,
  siteMetrics = { totalVisitors: 0, totalViews: 0 },
}: AuthGateScreenProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const nonUsBlocked = !geoStatus.loading && !geoStatus.isUsResident;

  return (
    <div className="min-h-screen bg-auth-canvas text-slate-900 dark:text-slate-100 flex flex-col transition-colors duration-200">
      {/* Minimal Single-Row Header */}
      <header className="h-16 px-6 lg:px-10 bg-white/75 dark:bg-slate-950/70 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-8 shrink-0">
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="w-8 h-8 rounded-lg overflow-hidden border border-emerald-500/40 bg-slate-950 shrink-0 shadow-xs">
            <img
              src="/assets/aistudio/megaman_24e967b9.png"
              alt="MegaManager logo"
              className="w-full h-full object-cover"
            />
          </span>
          <span className="font-display text-lg font-bold tracking-tight bg-gradient-to-r from-emerald-600 to-green-500 dark:from-emerald-400 dark:to-lime-300 bg-clip-text text-transparent whitespace-nowrap shrink-0">
            MegaManager
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <WebsiteTrafficEye
            totalVisitors={siteMetrics.totalVisitors}
            totalViews={siteMetrics.totalViews}
          />
          {onToggleTheme && (
            <motion.button
              type="button"
              onClick={onToggleTheme}
              whileTap={{ scale: 0.94 }}
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </motion.button>
          )}
        </div>
      </header>

      {/* Main Split Stage */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 lg:px-10 py-8 lg:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        {/* Left: Calm, Focused Sign-In Anchor */}
        <section className="lg:col-span-5 flex items-center justify-center py-6 lg:py-0">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-sm space-y-7"
          >
            <div className="space-y-4">
              <motion.div
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.2, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
                className="w-12 h-12 rounded-xl overflow-hidden border border-emerald-500/40 bg-slate-950 flex items-center justify-center shadow-sm"
              >
                <img
                  src="/assets/aistudio/megaman_24e967b9.png"
                  alt="MegaManager"
                  className="w-full h-full object-cover"
                />
              </motion.div>

              <div className="space-y-2">
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-red-700 dark:text-red-400 text-balance">
                  Sign in to MegaManager
                </h1>
                <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  Direct access to backend endpoints, Firestore database records, and system controls.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              {nonUsBlocked ? (
                <div
                  role="alert"
                  className="p-4 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-xs text-rose-800 dark:text-rose-200 space-y-2"
                >
                  <div className="flex items-center gap-2 font-bold text-rose-700 dark:text-rose-300">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>US Residents Only — Login Blocked</span>
                  </div>
                  <p className="leading-relaxed">
                    {geoStatus.reason ||
                      `Detected location (${geoStatus.countryCode || 'Non-US'}, IP ${geoStatus.clientIp || 'unknown'}) is outside the United States.`}
                  </p>
                </div>
              ) : (
                <div
                  className={`px-3.5 py-2 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200 ${
                    !geoStatus.loading ? 'residency-pulse-badge' : ''
                  }`}
                >
                  {!geoStatus.loading ? (
                    <span className="residency-pulse-dot w-2 h-2 rounded-full bg-emerald-500 text-emerald-500 shrink-0" />
                  ) : (
                    <Globe className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  )}
                  <span>
                    {geoStatus.loading
                      ? 'Verifying US network location...'
                      : `US Residents Only verified${
                          geoStatus.city || geoStatus.region
                            ? ` · ${[geoStatus.city, geoStatus.region].filter(Boolean).join(', ')}`
                            : ''
                        }${geoStatus.clientIp ? ` (${geoStatus.clientIp})` : ''}`}
                  </span>
                </div>
              )}

              <GoogleSignInButton
                onClick={onSignIn}
                loading={loading}
                disabled={nonUsBlocked || geoStatus.loading}
                label={nonUsBlocked ? 'US IP Required to Sign In' : 'Continue with Google'}
                fullWidth
              />

              <AnimatePresence initial={false}>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16 }}
                    role="alert"
                    className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/90 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300 leading-relaxed flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="pt-5 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Google account picker</span>
              <span aria-hidden="true">·</span>
              <span>US Residents Only</span>
            </div>
          </motion.div>
        </section>

        {/* Right: Serene Architectural Canvas (Zero Text Clutter) */}
        <section className="hidden lg:flex lg:col-span-7 items-stretch">
          <motion.div
            initial={{ opacity: 0, scale: 0.985 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.28, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
            className="w-full min-h-[520px] max-h-[calc(100vh-9rem)] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 relative bg-slate-900 shadow-xs"
          >
            {!imgFailed ? (
              <img
                src={loginArchitecturalCanvas}
                alt="MegaManager workspace architecture"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover transition-transform duration-700 ease-out hover:scale-[1.015]"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-950 flex items-center justify-center p-12">
                <div className="w-24 h-24 rounded-2xl border border-indigo-400/20 bg-indigo-500/10 flex items-center justify-center">
                  <ShieldCheck className="w-10 h-10 text-indigo-300" />
                </div>
              </div>
            )}

            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/65 via-slate-950/10 to-transparent"
              aria-hidden="true"
            />
            <div className="absolute bottom-6 left-7 right-7 flex items-center gap-2 text-xs text-white/90">
              <span className="font-display font-medium">MegaManager</span>
              <span aria-hidden="true" className="text-white/50">·</span>
              <span className="text-white/75">Account &amp; Campaign Operations</span>
            </div>
          </motion.div>
        </section>
      </main>
    </div>
  );
}
