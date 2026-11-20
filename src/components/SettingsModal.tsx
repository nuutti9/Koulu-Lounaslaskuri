import React, { useState, useEffect, useRef } from 'react';
import type { User } from '@supabase/supabase-js';
import { analyticsHeaders, trackFunnel } from "@/lib/analytics";
import { getSchoolPath } from '@/lib/school-url';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: string;
  toggleTheme: () => void;
  user: User | null;
  hasSubscription: boolean | null;
  defaultOpenFaq?: boolean;
}

export default function SettingsModal({ isOpen, onClose, theme, toggleTheme, user, hasSubscription, defaultOpenFaq }: SettingsModalProps) {
  const [isFaqOpen, setIsFaqOpen] = useState(Boolean(defaultOpenFaq));
  const [isLoadingCheckout, setIsLoadingCheckout] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<'yearly' | 'monthly'>('yearly');
  const [schoolsList, setSchoolsList] = useState<{ id: string; name: string }[]>([]);

  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    boxRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key !== "Tab") return;
      const controls = boxRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input");
      if (!controls?.length) return;
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", keydown);
    return () => { document.removeEventListener("keydown", keydown); previous?.focus(); };
  }, [isOpen, onClose]);

  const manageSubscription = async () => {
    if (isLoadingCheckout) return;
    setIsLoadingCheckout(true);
    try {
      const response = await fetch("/api/billing-portal", { method: "POST" });
      const data = await response.json();
      if (response.ok && typeof data.url === "string" && new URL(data.url).origin === "https://billing.stripe.com") window.location.href = data.url;
      else alert(data.error || "Tilauksen hallintaa ei voitu avata.");
    } catch { alert("Tilauksen hallintaa ei voitu avata."); }
    finally { setIsLoadingCheckout(false); }
  };

  const [prices, setPrices] = useState<{ monthly: number; yearly: number; available: boolean } | null>(null);
  const [priceError, setPriceError] = useState(false);
  useEffect(() => {
    if (!isOpen || hasSubscription) return;
    let cancelled = false;
    fetch("/api/plans").then(async response => {
      if (!response.ok) throw new Error("Plans unavailable");
      return response.json();
    }).then(data => {
      if (typeof data.monthly !== "number" || typeof data.yearly !== "number") throw new Error("Invalid prices");
      if (!cancelled) setPrices(data);
    }).catch(() => { if (!cancelled) setPriceError(true); });
    return () => { cancelled = true; };
  }, [isOpen, hasSubscription]);
  const formatPrice = (value: number) => new Intl.NumberFormat("fi-FI", { style: "currency", currency: "EUR" }).format(value);
  const MONTHLY_PRICE = prices ? formatPrice(prices.monthly) : "…";
  const YEARLY_PRICE = prices ? formatPrice(prices.yearly) : "…";
  const YEARLY_PER_MONTH_PRICE = prices ? formatPrice(prices.yearly / 12) : "…";

  useEffect(() => {
    if (!isFaqOpen || schoolsList.length > 0) return;
    fetch("/schools.json")
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => setSchoolsList(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, [isFaqOpen, schoolsList.length]);

  const handleSubscribe = async (priceId: string) => {
    if (isLoadingCheckout || !prices?.available) return;
    setIsLoadingCheckout(true);
    trackFunnel("checkout_started", { plan: selectedPlan });
    try {
      const res = await fetch('/api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json', ...analyticsHeaders() }, body: JSON.stringify({ priceId }) });
      const data = await res.json();
      if (res.ok && typeof data.url === "string" && new URL(data.url).origin === "https://checkout.stripe.com") {
        window.location.href = data.url;
      } else {
        trackFunnel("checkout_failed", { status: res.status });
        alert("Virhe: " + (data.error || "Tuntematon virhe"));
      }
    } catch {
      trackFunnel("checkout_failed");
      alert("Virhe yhdistettäessä maksuvälittäjään.");
    } finally {
      setIsLoadingCheckout(false);
    }
  };
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0, 0, 0, 0.7)",
        backdropFilter: "blur(5px)",
        WebkitBackdropFilter: "blur(5px)",
        zIndex: 3000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        opacity: isOpen ? 1 : 0,
        pointerEvents: isOpen ? "auto" : "none",
        transition: "opacity 0.3s",
      }}
      onClick={onClose}
    >
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        style={{
          background: "var(--secondary-bg)",
          width: "90%",
          maxWidth: 400,
          borderRadius: 24,
          padding: 24,
          position: "relative",
          border: "var(--ios-border)",
          transform: isOpen ? "scale(1)" : "scale(0.95)",
          transition: "transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1)",
          maxHeight: "85vh",
          overflowY: "auto",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          aria-label="Sulje asetukset"
          style={{
            position: "absolute",
            top: 16,
            right: 16,
            background: "var(--tertiary-bg)",
            border: "none",
            borderRadius: "50%",
            width: 32,
            height: 32,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            color: "var(--text)",
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>

        <h2 id="settings-title" style={{ fontSize: 24, fontWeight: 700, marginBottom: 24, color: "var(--text)" }}>Asetukset</h2>

        {/* Theme Toggle */}
        <div style={{ marginBottom: 24, padding: 16, background: "var(--tertiary-bg)", borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 16, fontWeight: 600, color: "var(--text)" }}>Tumma tila</span>
          <button
            role="switch"
            aria-checked={theme === "dark"}
            aria-label="Tumma tila"
            onClick={toggleTheme}
            style={{ 
              width: 50,
              height: 30,
              border: "none",
              background: theme === "dark" ? "var(--accent)" : "rgba(0,0,0,0.2)", 
              borderRadius: 15, 
              position: "relative", 
              cursor: "pointer",
              transition: "0.3s"
            }}
          >
            <div 
              style={{ 
                width: 26, 
                height: 26, 
                background: "#fff", 
                borderRadius: "50%", 
                position: "absolute", 
                top: 2, 
                left: theme === "dark" ? 22 : 2, 
                transition: "0.3s",
                boxShadow: "0 2px 5px rgba(0,0,0,0.2)"
              }}
            />
          </button>
        </div>

        {/* Subscription Info */}
        <div style={{ marginBottom: 24, padding: 16, background: "var(--tertiary-bg)", borderRadius: 16 }}>
          <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 8, color: "var(--text)" }}>Pro · AI-analyysi</h3>
          {(priceError || prices?.available === false) && <p role="status" style={{ fontSize: 13, lineHeight: 1.5 }}>Maksaminen ei ole juuri nyt käytettävissä. Voit jatkaa ilmaisen laskurin käyttöä.</p>}
          {user ? (
            hasSubscription ? (
              <div><p style={{ fontSize: 14, color: "var(--text-dim)", marginBottom: 12 }}>
                Tilauksesi on <strong style={{ color: "var(--accent)" }}>aktiivinen</strong>. Voit käyttää tekoälyä.
              </p><button className="btn-primary" onClick={manageSubscription} disabled={isLoadingCheckout}>{isLoadingCheckout ? "Avataan…" : "Hallitse tilausta"}</button></div>
            ) : (
              <>
                <p style={{ fontSize: 14, color: "var(--text-dim)", marginBottom: 16 }}>
                  Tilaa tekoälyominaisuudet käyttöösi, niin voit skannata ja tunnistaa ruoat automaattisesti!
                </p>
                <div style={{ display: "flex", gap: 12, flexDirection: "column" }}>
                  
                  {/* Yearly (Expandable) */}
                  <div 
                    onClick={() => setSelectedPlan('yearly')}
                    style={{ 
                      padding: 16, 
                      background: selectedPlan === 'yearly' ? "rgba(255,255,255,0.05)" : "rgba(255,255,255,0.02)", 
                      borderRadius: 16, 
                      border: selectedPlan === 'yearly' ? "1px solid var(--accent)" : "1px solid var(--ios-border)", 
                      cursor: "pointer",
                      transition: "all 0.2s ease",
                      textAlign: "center"
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 8, flexDirection: "column" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <h4 style={{ margin: 0, fontSize: 16, color: "var(--text)", fontWeight: 600 }}>Vuositilaus</h4>
                        <span style={{ background: "var(--accent)", color: "#fff", fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 10, textTransform: "uppercase" }}>Suositeltu</span>
                      </div>
                      <div style={{ color: "var(--text-dim)", fontSize: 13, fontWeight: 500 }}>
                        {YEARLY_PRICE} / vuosi <span style={{ opacity: 0.7 }}>(vain {YEARLY_PER_MONTH_PRICE} / kk)</span>
                      </div>
                    </div>
                    
                    {selectedPlan === 'yearly' && (
                      <div style={{ marginTop: 12 }}>
                        <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--text-dim)", lineHeight: 1.4 }}>Rajaton tekoäly kokonaiseksi vuodeksi edullisemmin.</p>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleSubscribe(process.env.NEXT_PUBLIC_STRIPE_YEARLY_PRICE_ID || ""); }}
                          disabled={isLoadingCheckout || !prices?.available}
                          style={{ width: "100%", padding: "12px 16px", borderRadius: 12, background: "var(--accent)", color: "#fff", fontWeight: 600, border: "none", cursor: "pointer", opacity: isLoadingCheckout ? 0.7 : 1, fontSize: 15, transition: "0.2s" }}
                        >
                          {isLoadingCheckout ? "Avataan..." : "Tilaa Vuositilaus"}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Monthly (Expandable) */}
                  <div 
                    onClick={() => setSelectedPlan('monthly')}
                    style={{ 
                      padding: 16, 
                      background: selectedPlan === 'monthly' ? "rgba(255,255,255,0.05)" : "rgba(255,255,255,0.02)", 
                      borderRadius: 16, 
                      border: selectedPlan === 'monthly' ? "1px solid var(--text-dim)" : "1px solid var(--ios-border)", 
                      cursor: "pointer",
                      transition: "all 0.2s ease",
                      textAlign: "center"
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", flexDirection: "column", gap: 4 }}>
                      <h4 style={{ margin: 0, fontSize: 16, color: "var(--text)", fontWeight: 600 }}>Kuukausitilaus</h4>
                      <div style={{ color: "var(--text-dim)", fontSize: 13, fontWeight: 500 }}>{MONTHLY_PRICE} / kk</div>
                    </div>
                    
                    {selectedPlan === 'monthly' && (
                      <div style={{ marginTop: 12 }}>
                        <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--text-dim)", lineHeight: 1.4 }}>Maksa kuukausi kerrallaan. Peru milloin tahansa.</p>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleSubscribe(process.env.NEXT_PUBLIC_STRIPE_MONTHLY_PRICE_ID || ""); }}
                          disabled={isLoadingCheckout || !prices?.available}
                          style={{ width: "100%", padding: "12px 16px", borderRadius: 12, background: "var(--text)", color: "var(--bg)", fontWeight: 600, border: "none", cursor: "pointer", opacity: isLoadingCheckout ? 0.7 : 1, fontSize: 15, transition: "0.2s" }}
                        >
                          {isLoadingCheckout ? "Avataan..." : "Tilaa Kuukausitilaus"}
                        </button>
                      </div>
                    )}
                  </div>
                  
                </div>
              </>
            )
          ) : (
            <p style={{ fontSize: 14, color: "var(--text-dim)", marginBottom: 12 }}>
              Kirjaudu sisään hallitaksesi tekoäly-tilaustasi.
            </p>
          )}
        </div>

        {/* Contact */}
        <div style={{ marginBottom: 24, marginTop: 24, padding: 16, background: "var(--tertiary-bg)", borderRadius: 16, textAlign: "center" }}>
          <p style={{ fontSize: 14, color: "var(--text-dim)", marginBottom: 10, lineHeight: 1.5 }}>
            Palautetta, ongelmia tai ehdotuksia?
          </p>
          <a
            href="mailto:Koululounaslaskuri@gmail.com"
            style={{
              display: "inline-block",
              padding: "10px 22px",
              background: "var(--accent)",
              color: "#fff",
              borderRadius: 20,
              fontWeight: 600,
              fontSize: 14,
              textDecoration: "none",
            }}
          >
            Ota yhteyttä
          </a>
        </div>

        {/* FAQ Accordion */}
        <div>
          <button 
            onClick={() => setIsFaqOpen(!isFaqOpen)}
            style={{
              width: "100%",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "16px",
              background: "var(--tertiary-bg)",
              border: "none",
              borderRadius: isFaqOpen ? "16px 16px 0 0" : 16,
              color: "var(--text)",
              fontSize: 16,
              fontWeight: 600,
              cursor: "pointer",
              transition: "0.2s"
            }}
          >
            Tietoa sovelluksesta (FAQ)
            <svg 
              width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
              style={{ transform: isFaqOpen ? "rotate(180deg)" : "rotate(0deg)", transition: "0.3s" }}
            >
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </button>
          
          {isFaqOpen && (
            <div style={{ padding: 16, background: "var(--tertiary-bg)", borderTop: "1px solid var(--ios-border)", borderRadius: "0 0 16px 16px" }}>
              {/* Tekoälyn hyödyt */}
              <div style={{ marginBottom: 24 }}>
                <h3 style={{ fontSize: 15, color: "var(--text)", marginBottom: 8 }}>Mitä hyötyä tekoälystä on?</h3>
                <p style={{ fontSize: 13, color: "var(--text-dim)", lineHeight: 1.5 }}>
                  Tekoälyn avulla sinun ei tarvitse kantaa ruokavaakaa kouluun! Voit vain ottaa kuvan annoksestasi tai kuvailla sitä sanallisesti, ja tekoäly arvioi automaattisesti lautasellasi olevan ruoan grammamäärän. Tämä tekee makrojen ja kaloreiden seurannasta nopeaa ja helppoa, sillä arvioidut ruoat yhdistetään suoraan koulusi viralliseen ruokalistaan ja ravintosisältöihin.
                </p>
              </div>

              {/* Mihin tiedot perustuvat */}
              <div style={{ marginBottom: 24 }}>
                <h3 style={{ fontSize: 15, color: "var(--text)", marginBottom: 8 }}>Mihin tiedot perustuvat?</h3>
                <p style={{ fontSize: 13, color: "var(--text-dim)", lineHeight: 1.5 }}>
                  Otamme tiedot suoraan koulujen virallisilta ruokalistoilta.
                </p>
              </div>

              {/* SEO Links */}
              <div>
                <h2 style={{ fontSize: 15, fontWeight: 600, color: "var(--text)", marginBottom: 12 }}>Tuetut koulut ja ruokalistat</h2>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 13 }}>
                  {schoolsList.map((school, i) => (
                    <a key={i} href={getSchoolPath(school)} style={{ color: "var(--text-dim)", textDecoration: "none", padding: "4px 8px", background: "rgba(255,255,255,0.05)", borderRadius: 8 }}>
                      {school.name} ruokalista
                    </a>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
