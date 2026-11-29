import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  LockKeyhole,
  Mail,
  MessageSquare,
  Moon,
  PhoneCall,
  Sun,
  User as UserIcon,
  UserCheck,
  Video,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { t } from '../i18n/translations';
import type { SupportedLanguage, ThemeMode } from '../types/domain';
import { checkUsernameAvailability, registerUserProfile } from '../services/firestoreService';
import { normalizeUsername, validateUsername } from '../utils/chatUtils';

interface AuthViewProps {
  firebaseUser: User | null;
  authLoading?: boolean;
  authError?: string | null;
  lang: SupportedLanguage;
  theme: ThemeMode;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  /** Kept temporarily for compatibility with the app shell; authentication is handled here using email/password. */
  onGoogleSignIn?: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onProfileCreated: () => void;
}

type AuthMode = 'login' | 'register' | 'forgot';

const copy = {
  en: {
    login: 'Sign in', register: 'Create account', forgot: 'Reset password', welcome: 'Your conversations start here',
    subtitle: 'A calmer way to connect with the people who matter.', email: 'Email address', password: 'Password',
    fullName: 'Full name', confirmPassword: 'Confirm password', remember: 'Remember me', forgotLink: 'Forgot password?',
    newAccount: 'New to Nidaa?', existingAccount: 'Already have an account?', createLink: 'Create an account', loginLink: 'Sign in',
    sendReset: 'Send reset link', backLogin: 'Back to sign in', passwordHint: 'At least 8 characters, including an uppercase letter and a number.',
    mismatch: 'Passwords do not match.', weak: 'Use at least 8 characters, one uppercase letter, one lowercase letter, and one number.',
    invalidEmail: 'Enter a valid email address.', resetSent: 'If an account exists for this email, a password reset link has been sent.',
    registered: 'Account created. Complete your profile to get started.', generic: 'Something went wrong. Please try again.',
    invalidCredential: 'Email or password is incorrect.', emailInUse: 'An account already exists with this email.',
    weakPassword: 'Choose a stronger password (at least 8 characters).',
    tooMany: 'Too many attempts. Please wait a moment and try again.',
    fullNameRequired: 'Enter your full name.', keepPrivate: 'Your account and conversations stay yours.',
  },
  ar: {
    login: 'تسجيل الدخول', register: 'إنشاء حساب', forgot: 'استعادة كلمة المرور', welcome: 'ابدأ تواصلك من هنا',
    subtitle: 'طريقة هادئة للتواصل مع الأشخاص الذين يهمونك.', email: 'البريد الإلكتروني', password: 'كلمة المرور',
    fullName: 'الاسم الكامل', confirmPassword: 'تأكيد كلمة المرور', remember: 'تذكر تسجيل الدخول', forgotLink: 'نسيت كلمة المرور؟',
    newAccount: 'جديد في نداء؟', existingAccount: 'لديك حساب بالفعل؟', createLink: 'أنشئ حساباً جديداً', loginLink: 'سجل الدخول',
    sendReset: 'إرسال رابط الاستعادة', backLogin: 'العودة لتسجيل الدخول', passwordHint: '٨ أحرف على الأقل مع حرف كبير ورقم.',
    mismatch: 'كلمتا المرور غير متطابقتين.', weak: 'استخدم ٨ أحرف على الأقل، وحرفاً كبيراً وصغيراً ورقماً.',
    invalidEmail: 'أدخل بريداً إلكترونياً صالحاً.', resetSent: 'إذا كان البريد مرتبطاً بحساب، فسيصلك رابط إعادة تعيين كلمة المرور.',
    registered: 'تم إنشاء الحساب. أكمل ملفك الشخصي للبدء.', generic: 'حدث خطأ. يرجى المحاولة مرة أخرى.',
    invalidCredential: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.', emailInUse: 'يوجد حساب مسجل بهذا البريد الإلكتروني بالفعل.',
    weakPassword: 'اختر كلمة مرور أقوى (٨ أحرف على الأقل).',
    tooMany: 'محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.',
    fullNameRequired: 'أدخل اسمك الكامل.', keepPrivate: 'حسابك ومحادثاتك تبقى ملكاً لك.',
  },
} as const;

function friendlyAuthError(error: unknown, lang: SupportedLanguage): string {
  const code = (error as { code?: string } | null)?.code || '';
  const messages: Record<string, keyof typeof copy.en> = {
    'auth/invalid-email': 'invalidEmail',
    'auth/invalid-credential': 'invalidCredential',
    'auth/wrong-password': 'invalidCredential',
    'auth/user-not-found': 'invalidCredential',
    'auth/email-already-in-use': 'emailInUse',
    'auth/weak-password': 'weakPassword',
    'auth/too-many-requests': 'tooMany',
  };
  const key = messages[code];
  return key ? copy[lang][key] : copy[lang].generic;
}

export function AuthView({
  firebaseUser,
  lang,
  theme,
  onToggleLanguage,
  onToggleTheme,
  onSignOut,
  onProfileCreated,
}: AuthViewProps) {
  const words = copy[lang];
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; success: boolean } | null>(null);

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState(firebaseUser?.displayName || '');
  const [bio, setBio] = useState('');
  const [availability, setAvailability] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [validationReason, setValidationReason] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (firebaseUser?.displayName && !displayName) setDisplayName(firebaseUser.displayName);
  }, [firebaseUser, displayName]);

  useEffect(() => {
    if (!firebaseUser) return;
    const raw = username.trim();
    if (!raw) { setAvailability('idle'); setValidationReason(null); return; }
    const check = validateUsername(raw);
    if (!check.valid) {
      setAvailability('invalid');
      setValidationReason(check.reason === 'too_short' ? t(lang, 'usernameInvalidTooShort') : check.reason === 'too_long' ? t(lang, 'usernameInvalidTooLong') : t(lang, 'usernameInvalidChars'));
      return;
    }
    setValidationReason(null);
    setAvailability('checking');
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try { const available = await checkUsernameAvailability(check.normalized); if (!cancelled) setAvailability(available ? 'available' : 'taken'); }
      catch { if (!cancelled) setAvailability('idle'); }
    }, 300);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [username, firebaseUser, lang]);

  const handleAuth = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    const normalizedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setMessage({ text: words.invalidEmail, success: false }); return;
    }
    if (mode === 'forgot') {
      setBusy(true);
      try { await sendPasswordResetEmail(auth, normalizedEmail); setMessage({ text: words.resetSent, success: true }); }
      catch (error) { setMessage({ text: friendlyAuthError(error, lang), success: false }); }
      finally { setBusy(false); }
      return;
    }
    if (mode === 'register') {
      if (!fullName.trim()) { setMessage({ text: words.fullNameRequired, success: false }); return; }
      if (password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
        setMessage({ text: words.weak, success: false }); return;
      }
      if (password !== confirmPassword) { setMessage({ text: words.mismatch, success: false }); return; }
    }
    setBusy(true);
    try {
      await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
      if (mode === 'register') {
        const credential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
        await updateProfile(credential.user, { displayName: fullName.trim() });
        setDisplayName(fullName.trim());
        setMessage({ text: words.registered, success: true });
      } else {
        await signInWithEmailAndPassword(auth, normalizedEmail, password);
      }
    } catch (error) {
      setMessage({ text: friendlyAuthError(error, lang), success: false });
    } finally { setBusy(false); }
  };

  const handleRegisterProfile = async (event: FormEvent) => {
    event.preventDefault();
    if (!firebaseUser) return;
    const check = validateUsername(username);
    if (!check.valid || availability === 'taken' || !displayName.trim()) return;
    setSubmitting(true); setSubmitError(null);
    try {
      if (!(await checkUsernameAvailability(check.normalized))) { setAvailability('taken'); return; }
      await registerUserProfile({ uid: firebaseUser.uid, email: firebaseUser.email || '', username: check.normalized, displayName: displayName.trim(), bio, avatarUrl: firebaseUser.photoURL || undefined, preferredLanguage: lang, theme });
      onProfileCreated();
    } catch (error) { setSubmitError(error instanceof Error ? error.message : words.generic); }
    finally { setSubmitting(false); }
  };

  const inputClass = 'w-full min-h-12 rounded-xl border border-slate-200 bg-white/80 px-4 text-sm text-slate-900 outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10 dark:border-slate-700 dark:bg-slate-950/70 dark:text-white';
  const switchMode = (next: AuthMode) => { setMessage(null); setMode(next); };

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="min-h-screen bg-[#f5f8f7] text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-7">
        <div className="flex items-center gap-2.5"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white shadow-lg shadow-teal-900/15"><PhoneCall className="h-4 w-4" /></span><span className="text-lg font-bold tracking-tight">{t(lang, 'appName')}</span></div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onToggleLanguage} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"><Globe className="h-4 w-4" />{lang === 'en' ? 'العربية' : 'English'}</button>
          <button type="button" onClick={onToggleTheme} aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'} className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">{theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}</button>
        </div>
      </header>

      <main className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-7xl items-center px-4 py-8 sm:px-7 sm:py-12">
        {!firebaseUser ? (
          <div className="mx-auto grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-white/80 bg-white shadow-[0_30px_100px_-45px_rgba(15,76,70,0.35)] dark:border-slate-800 dark:bg-slate-900 lg:grid-cols-[1fr_0.92fr]">
            <section className="relative hidden min-h-[660px] flex-col justify-between overflow-hidden bg-gradient-to-br from-[#063f3b] via-[#086b62] to-[#0d8274] p-10 text-white lg:flex">
              <div className="absolute -left-20 top-28 h-72 w-72 rounded-full border border-white/10"/><div className="absolute -left-8 top-40 h-48 w-48 rounded-full border border-white/10"/><div className="absolute -bottom-24 -right-20 h-80 w-80 rounded-full bg-teal-300/10 blur-2xl"/>
              <div className="relative"><div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/20"><PhoneCall className="h-5 w-5"/></div><p className="mt-8 text-sm font-semibold tracking-[0.18em] text-teal-100">NIDAA · CONNECTED</p><h1 className="mt-4 max-w-md text-4xl font-bold leading-tight">{words.welcome}</h1><p className="mt-4 max-w-sm text-base leading-7 text-teal-50/80">{words.subtitle}</p></div>
              <div className="relative rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15"><LockKeyhole className="h-4 w-4"/></span><div><p className="text-sm font-semibold">{words.keepPrivate}</p><p className="mt-1 text-xs text-teal-50/70">{t(lang, 'appTagline')}</p></div></div></div>
            </section>

            <section className="flex min-h-[620px] items-center justify-center px-5 py-9 sm:px-10 lg:px-12">
              <div className="w-full max-w-md">
                <div className="mb-8"><div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300"><LockKeyhole className="h-5 w-5"/></div><h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{mode === 'login' ? t(lang, 'signInTitle') : mode === 'register' ? words.register : words.forgot}</h2><p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">{mode === 'login' ? t(lang, 'signInSubtitle') : mode === 'register' ? words.subtitle : words.resetSent}</p></div>
                <form onSubmit={handleAuth} className="space-y-4">
                  {mode === 'register' && <label className="block"><span className="mb-1.5 block text-sm font-medium">{words.fullName}</span><span className="relative block"><UserIcon className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/><input className={`${inputClass} ps-11`} autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} required maxLength={60} /></span></label>}
                  <label className="block"><span className="mb-1.5 block text-sm font-medium">{words.email}</span><span className="relative block"><Mail className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/><input className={`${inputClass} ps-11`} type="email" autoComplete="email" inputMode="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} required /></span></label>
                  {mode !== 'forgot' && <label className="block"><span className="mb-1.5 block text-sm font-medium">{words.password}</span><span className="relative block"><LockKeyhole className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/><input className={`${inputClass} ps-11 pe-12`} type={showPassword ? 'text' : 'password'} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === 'register' ? 8 : undefined} /><button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute end-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"><>{showPassword ? <EyeOff className="h-4 w-4"/> : <Eye className="h-4 w-4"/>}</></button></span>{mode === 'register' && <span className="mt-1.5 block text-xs text-slate-500">{words.passwordHint}</span>}</label>}
                  {mode === 'register' && <label className="block"><span className="mb-1.5 block text-sm font-medium">{words.confirmPassword}</span><input className={inputClass} type={showPassword ? 'text' : 'password'} autoComplete="new-password" dir="ltr" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={8} /></label>}
                  {mode === 'login' && <div className="flex items-center justify-between gap-3 text-sm"><label className="inline-flex cursor-pointer items-center gap-2 text-slate-600 dark:text-slate-300"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-teal-700"/>{words.remember}</label><button type="button" onClick={() => switchMode('forgot')} className="font-semibold text-teal-700 hover:text-teal-800 dark:text-teal-400">{words.forgotLink}</button></div>}
                  {message && <p role={message.success ? 'status' : 'alert'} className={`rounded-xl px-3.5 py-3 text-sm leading-5 ${message.success ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'}`}>{message.text}</p>}
                  <button type="submit" disabled={busy} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white shadow-lg shadow-teal-900/15 transition hover:-translate-y-0.5 hover:bg-teal-800 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60">{busy && <Loader2 className="h-4 w-4 animate-spin"/>}{mode === 'login' ? t(lang, 'signInTitle') : mode === 'register' ? words.register : words.sendReset}</button>
                </form>
                <div className="mt-6 text-center text-sm text-slate-500">{mode === 'login' ? <>{words.newAccount} <button type="button" onClick={() => switchMode('register')} className="font-semibold text-teal-700 hover:underline dark:text-teal-400">{words.createLink}</button></> : mode === 'register' ? <>{words.existingAccount} <button type="button" onClick={() => switchMode('login')} className="font-semibold text-teal-700 hover:underline dark:text-teal-400">{words.loginLink}</button></> : <button type="button" onClick={() => switchMode('login')} className="font-semibold text-teal-700 hover:underline dark:text-teal-400">{words.backLogin}</button>}</div>
                <div className="mt-8 flex items-center justify-center gap-2 text-xs text-slate-400"><CheckCircle2 className="h-3.5 w-3.5 text-teal-600"/>{words.keepPrivate}</div>
              </div>
            </section>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900 sm:p-8">
            <div className="mb-6"><h1 className="text-2xl font-bold">{t(lang, 'completeProfileTitle')}</h1><p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{t(lang, 'completeProfileSubtitle')}</p></div>
            <form onSubmit={handleRegisterProfile} className="space-y-4">
              <label className="block"><span className="mb-1.5 block text-sm font-medium">{t(lang, 'usernameLabel')}</span><div className="relative"><span className="absolute inset-y-0 start-4 flex items-center text-slate-400">@</span><input className={`${inputClass} ps-9`} value={username} onChange={(e) => setUsername(normalizeUsername(e.target.value))} placeholder="omar_99" autoComplete="username" dir="ltr" required /></div><div className="mt-1.5 flex justify-between text-xs"><span className="text-slate-500">{validationReason || t(lang, 'usernameHint')}</span>{availability === 'checking' && <Loader2 className="h-3.5 w-3.5 animate-spin"/>}{availability === 'available' && <span className="text-emerald-600">{t(lang, 'usernameAvailable')}</span>}{availability === 'taken' && <span className="text-rose-600">{t(lang, 'usernameTaken')}</span>}</div></label>
              <label className="block"><span className="mb-1.5 block text-sm font-medium">{t(lang, 'displayNameLabel')}</span><input className={inputClass} value={displayName} onChange={(e) => setDisplayName(e.target.value)} required maxLength={60}/></label>
              <label className="block"><span className="mb-1.5 block text-sm font-medium">{t(lang, 'bioLabel')}</span><input className={inputClass} value={bio} onChange={(e) => setBio(e.target.value)} placeholder={t(lang, 'bioPlaceholder')} maxLength={160}/></label>
              {submitError && <p role="alert" className="text-sm text-rose-600">{submitError}</p>}
              <div className="flex gap-3 pt-2"><button type="button" onClick={() => void onSignOut()} className="min-h-12 rounded-xl border border-slate-200 px-4 text-sm font-medium dark:border-slate-700">{t(lang, 'signOut')}</button><button type="submit" disabled={submitting || availability !== 'available' || !displayName.trim()} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white disabled:opacity-50">{submitting && <Loader2 className="h-4 w-4 animate-spin"/>}{submitting ? t(lang, 'creatingAccount') : t(lang, 'createAccountBtn')}</button></div>
            </form>
          </div>
        )}
      </main>
      <footer className="pb-5 text-center text-xs text-slate-400"><span className="inline-flex items-center gap-2"><Video className="h-3.5 w-3.5"/><UserCheck className="h-3.5 w-3.5"/><MessageSquare className="h-3.5 w-3.5"/>{t(lang, 'appName')}</span></footer>
    </div>
  );
}
