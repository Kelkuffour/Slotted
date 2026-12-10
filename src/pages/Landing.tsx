import React, { useEffect, useState } from 'react';
import { PHOTOS } from '../photos';
import { BUSINESSES } from '../data';
import { useStore, getBusiness } from '../lib/store';
import { openState } from '../lib/time';
import { TradeMark, IconCalendar, IconCheck, IconWhatsApp, IconQr, IconClock, IconGrid } from '../components/Icons';
import { SALES_WHATSAPP, SALES_INSTAGRAM } from '../config';
import { AuthCard, openAuth } from './AuthCard';
import { HeroDashboard } from './HeroDashboard';
import { goTo } from '../components/LandingNav';

// Landing page: dark glass hero with sign-up, light feature grid, dark "for your clients"
// block with the live dashboard, example shops as a photo bento, pricing and a closing panel.

const CTA_LABEL = 'Get your booking link';
const WA_HREF = SALES_WHATSAPP ? `https://wa.me/${SALES_WHATSAPP}?text=${encodeURIComponent('Hi, I want a booking link for my business.')}` : undefined;

const FEATURES = [
  { Icon: IconCalendar, t: 'Day, week and month views' },
  { Icon: IconCheck, t: 'No double bookings' },
  { Icon: IconWhatsApp, t: 'One-tap WhatsApp' },
  { Icon: IconGrid, t: 'Your whole team' },
  { Icon: IconClock, t: 'Walk-ins and no-shows' },
  { Icon: IconQr, t: 'Link and QR sticker' },
];

const CLIENT_STEPS = [
  { t: 'Open your link', d: 'From your Instagram bio, a WhatsApp reply or the QR sticker on your door.' },
  { t: 'Pick a free time', d: 'Only real free times show: your hours and services, minus anything already booked.' },
  { t: 'Keep the ticket', d: 'Every booking gets a code. Clients add it to their calendar or cancel from it.' },
];

const SETUP_INCLUDES = [
  'Your booking page with services, prices and staff',
  'Owner dashboard with your week on one screen',
  'QR sticker for your door or mirror',
  'Help adding the link to Instagram and WhatsApp',
];

const NAV = [
  { id: 'features', label: 'Features' },
  { id: 'clients', label: 'For clients' },
  { id: 'examples', label: 'Examples' },
  { id: 'pricing', label: 'Pricing' },
];

const Arrow = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

// The interactive action button: a pill with a round icon well.
function ActionButton({ children, onClick, href, tone = 'light', wide = false }: {
  children: React.ReactNode; onClick?: () => void; href?: string; tone?: 'light' | 'dark'; wide?: boolean;
}) {
  const cls = `gx-action is-${tone}${wide ? ' is-wide' : ''}`;
  const inner = (<><span>{children}</span><i aria-hidden="true"><Arrow /></i></>);
  return href ? <a className={cls} href={href}>{inner}</a> : <button type="button" className={cls} onClick={onClick}>{inner}</button>;
}

function Nav() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [open]);
  const go = (id: string) => { setOpen(false); setTimeout(() => goTo(id), open ? 200 : 0); };
  const auth = (m: 'signup' | 'login') => { setOpen(false); setTimeout(() => openAuth(m), open ? 200 : 0); };
  return (
    <header className="gx-nav-wrap">
      <nav className="gx-nav" aria-label="Main">
        <a href="#home" className="gx-logo" onClick={(e) => { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }); }}>Slotted</a>
        <ul className="gx-links">
          {NAV.map((n) => <li key={n.id}><button type="button" onClick={() => go(n.id)}>{n.label}</button></li>)}
        </ul>
        <button type="button" className="gx-login" onClick={() => auth('login')}>Log in</button>
        <button type="button" className="gx-nav-cta" onClick={() => auth('signup')}>{CTA_LABEL}</button>
        <button type="button" className="gx-burger" aria-expanded={open} aria-controls="gx-menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((o) => !o)}>
          <span /><span />
        </button>
      </nav>
      <div id="gx-menu" className={`gx-menu${open ? ' is-open' : ''}`} hidden={!open}>
        {NAV.map((n) => <button key={n.id} type="button" onClick={() => go(n.id)}>{n.label}</button>)}
        <button type="button" onClick={() => auth('login')}>Log in</button>
        <button type="button" className="gx-menu-cta" onClick={() => auth('signup')}>{CTA_LABEL}</button>
      </div>
    </header>
  );
}

// Scroll depth: pictures (never text) drift at their own speed while their section is on
// screen. Each [data-plx] element gets --plx (px) and --plx-p (0–1, how far into view).
// Moves only with the CSS `translate` property, so hover and tilt transforms still work.
function useParallax() {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const els = [...document.querySelectorAll<HTMLElement>('[data-plx]')];
    let raf = 0;
    const update = () => {
      raf = 0;
      const vh = innerHeight;
      const soft = innerWidth < 760 ? 0.5 : 1;
      for (const el of els) {
        const box = (el.closest('section, li') || el).getBoundingClientRect();
        if (box.bottom < -200 || box.top > vh + 200) continue;
        const speed = Number(el.dataset.plx) || 0;
        const max = (Number(el.dataset.plxMax) || 60) * soft;
        const d = box.top + box.height / 2 - vh / 2;
        el.style.setProperty('--plx', `${Math.max(-max, Math.min(max, -d * speed)).toFixed(1)}px`);
        el.style.setProperty('--plx-p', Math.max(0, Math.min(1, (vh - box.top) / (vh * 0.9))).toFixed(3));
      }
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    return () => { removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); cancelAnimationFrame(raf); };
  }, []);
}

export function Landing() {
  useParallax();
  const store = useStore();
  const kofi = getBusiness('kofi-cuts', store)!;
  const braids = PHOTOS['adjoa-braids'];
  const barber = PHOTOS['kofi-cuts'];

  return (
    <div className="gx">
      <Nav />

      <section className="gx-hero gx-dark" aria-labelledby="hero-h">
        {barber && <img className="gx-hero-img" src={barber.src} alt="" aria-hidden="true" data-plx="0.3" data-plx-max="60" />}
        <span className="gx-bigword" aria-hidden="true" data-plx="0.45" data-plx-max="60">BOOKED</span>
        <div className="gx-hero-in">
          <div className="gx-hero-copy gx-rise">
            <p className="gx-label is-emerald">Online booking for small businesses</p>
            <h1 id="hero-h" className="gx-h1">
              <span>Share one link on social media.</span>{' '}<span>Run your bookings on Slotted.</span>
            </h1>
            <p className="gx-lede">Clients pick a free time in under a minute, and it lands straight in your calendar.</p>
            <div className="gx-hero-actions">
              <ActionButton href="#kofi-cuts">Try a sample booking</ActionButton>
            </div>
            <ul className="gx-facts">
              <li>Built in Accra</li>
              <li>No app for your clients</li>
              <li>We set it up for you</li>
            </ul>
          </div>
          <div className="gx-rise is-late"><AuthCard /></div>
        </div>
      </section>

      <section id="features" className="gx-sec gx-features" aria-labelledby="s-features">
        <div className="gx-feat-head">
          <p className="gx-label">Features</p>
          <h2 id="s-features" className="gx-h2">Everything to run your day</h2>
          <p className="gx-body">The dashboard is built for busy days: quick to read, one tap to act.</p>
          <ul className="gx-feat-grid">
            {FEATURES.map(({ Icon, t }) => (
              <li key={t}><span className="gx-feat-ic"><Icon size={18} /></span>{t}</li>
            ))}
          </ul>
        </div>
        <figure className="gx-display">
          {braids && <img src={braids.src} alt={braids.alt} loading="lazy" decoding="async" data-plx="0.08" data-plx-max="28" />}
          <figcaption className="gx-glass gx-today">
            <div className="gx-today-top">
              <b>Today at Kofi Cuts</b>
              <span className="gx-live"><i />Booking page live</span>
            </div>
            {[['Kofi', 6, 8], ['Elikem', 5, 8], ['Junior', 3, 8]].map(([n, a, b]) => (
              <div key={n as string} className="gx-bar">
                <span>{n}</span>
                <span className="gx-track"><i style={{ width: `${((a as number) / (b as number)) * 100}%` }} /></span>
                <span className="gx-num">{a} of {b}</span>
              </div>
            ))}
            <p className="gx-today-foot"><span className="gx-dot" />1 new request waiting</p>
          </figcaption>
        </figure>
      </section>

      <section id="clients" className="gx-sec gx-block gx-light" aria-labelledby="s-clients">
        <div className="gx-block-copy">
          <p className="gx-label is-emerald">For your clients</p>
          <h2 id="s-clients" className="gx-h2">Booked in under a minute</h2>
          <p className="gx-lede">Your own page at slotted.app/your-shop, in your colours. No app and no account for your clients.</p>
          <ol className="gx-steps">
            {CLIENT_STEPS.map((s, i) => (
              <li key={s.t} className="gx-glass">
                <span className="gx-step-n">{String(i + 1).padStart(2, '0')}</span>
                <div><b>{s.t}</b><p>{s.d}</p></div>
              </li>
            ))}
          </ol>
        </div>
        <figure className="gx-window-stage">
          <div className="gx-window" data-plx="0.08" data-plx-max="36">
            <div className="gx-window-bar"><i /><i /><i /><span>slotted.app/dashboard</span></div>
            <div className="gx-window-body"><HeroDashboard biz={kofi} dayCount={4} /></div>
          </div>
          <p className="gx-glass gx-snippet" data-plx="0.2" data-plx-max="60">Ama Mensah booked a skin fade, 10:45 am</p>
          <p className="gx-bounce" data-plx="0.14" data-plx-max="48"><span className="gx-dot" />New booking</p>
          <figcaption className="sr-only">The owner dashboard showing Kofi Cuts' week, with a new online booking arriving.</figcaption>
        </figure>
      </section>

      <section id="examples" className="gx-sec" aria-labelledby="s-examples">
        <div className="gx-sec-head">
          <p className="gx-label">Examples</p>
          <h2 id="s-examples" className="gx-h2">Built for any business that runs on appointments</h2>
        </div>
        <ul className="gx-bento">
          {BUSINESSES.map((b0) => {
            const b = getBusiness(b0.slug, store)!;
            const o = openState(b);
            const ph = PHOTOS[b.slug];
            return (
              <li key={b.slug} className="gx-card">
                <div className="gx-card-img">
                  {ph ? <img src={ph.src} alt={ph.alt} loading="lazy" decoding="async" data-plx="0.05" data-plx-max="12" /> : <span className="gx-card-mark"><TradeMark trade={b.trade} size={64} /></span>}
                  <h3>{b.name}</h3>
                </div>
                <div className="gx-card-body">
                  <p>{b.tradeLabel}, {b.area}</p>
                  <p className={`gx-open${o.open ? ' is-open' : ''}`}>{o.text}</p>
                  <ActionButton href={`#${b.slug}`} tone="dark" wide>Try a sample booking</ActionButton>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section id="pricing" className="gx-sec gx-pricing" aria-labelledby="s-pricing">
        <div className="gx-sec-head">
          <p className="gx-label">Pricing</p>
          <h2 id="s-pricing" className="gx-h2">Simple pricing, set up for you</h2>
          <p className="gx-body">We are onboarding shops one at a time. We quote a simple monthly price on WhatsApp before anything is set up.</p>
        </div>
        <div className="gx-card gx-price">
          <div className="gx-card-img is-short">
            {barber && <img src={barber.src} alt="" aria-hidden="true" loading="lazy" decoding="async" />}
            <h3>Done-for-you setup</h3>
          </div>
          <div className="gx-card-body">
            <ul className="gx-checks">
              {SETUP_INCLUDES.map((t) => <li key={t}><IconCheck size={16} />{t}</li>)}
            </ul>
            <p className="gx-price-note">Price on WhatsApp, before setup</p>
            {WA_HREF
              ? <ActionButton href={WA_HREF} tone="dark" wide>Message us on WhatsApp</ActionButton>
              : <ActionButton onClick={() => openAuth('signup')} tone="dark" wide>{CTA_LABEL}</ActionButton>}
          </div>
        </div>
      </section>

      <section className="gx-sec gx-final gx-light" aria-labelledby="s-final">
        <span className="gx-bigword is-final" aria-hidden="true" data-plx="0.2" data-plx-max="60">SLOTTED</span>
        <p className="gx-label is-emerald">Get started</p>
        <h2 id="s-final" className="gx-h2">Let clients book themselves</h2>
        <p className="gx-lede">Send us your price list and opening hours. Clients start booking themselves, and you get your evenings back.</p>
        <div className="gx-final-actions">
          <ActionButton onClick={() => openAuth('signup')} tone="dark">{CTA_LABEL}</ActionButton>
          <button type="button" className="gx-textlink" onClick={() => openAuth('login')}>Log in</button>
        </div>
      </section>

      <footer className="gx-foot">
        <div className="gx-foot-top">
          <div>
            <span className="gx-logo is-dark">Slotted</span>
            <p>Online booking for businesses that run on appointments.</p>
          </div>
          <nav className="gx-foot-cols" aria-label="Footer">
            <div>
              <h3>Product</h3>
              <ul>
                <li><button type="button" onClick={() => goTo('features')}>Features</button></li>
                <li><button type="button" onClick={() => goTo('pricing')}>Pricing</button></li>
              </ul>
            </div>
            <div>
              <h3>For shops</h3>
              <ul>
                <li><button type="button" onClick={() => openAuth('login')}>Log in</button></li>
                <li><a href="#kofi-cuts">Try a sample booking</a></li>
                <li><button type="button" onClick={() => goTo('examples')}>Examples</button></li>
              </ul>
            </div>
            {(WA_HREF || SALES_INSTAGRAM) && (
              <div>
                <h3>Contact</h3>
                <ul>
                  {WA_HREF && <li><a href={WA_HREF} target="_blank" rel="noreferrer">WhatsApp</a></li>}
                  {SALES_INSTAGRAM && <li><a href={`https://instagram.com/${SALES_INSTAGRAM}`} target="_blank" rel="noreferrer">Instagram</a></li>}
                </ul>
              </div>
            )}
          </nav>
        </div>
        <div className="gx-foot-bottom">
          <p>© {new Date().getFullYear()} Slotted. Made in Accra.</p>
          <p>Shops and bookings shown on this page are examples.</p>
        </div>
      </footer>
    </div>
  );
}
