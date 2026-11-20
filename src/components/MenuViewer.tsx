"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import AuthModal from "@/components/AuthModal";
import SettingsModal from "@/components/SettingsModal";
import { analyticsHeaders, identifyAnalyticsUser, trackFunnel } from "@/lib/analytics";
import { User } from "@supabase/supabase-js";
import { prepareAnalysisImage, prepareSavedAnalysisImage } from "@/lib/analysis-image";

type MealData = {
  name: string;
  kcal: number;
  p: number;
  h: number;
  r: number;
};

type MenuMacro = Partial<Omit<MealData, "name">>;

type AromiMeal = {
  dishes?: Array<{ name?: string }>;
  macros?: MenuMacro;
};

type NutritiveFactor = {
  nutritiveFactorNames?: Array<{ name?: string }>;
  values?: Array<{ value100?: string }>;
};

type PowerestaRow = {
  names?: Array<{ name?: string }>;
  nutritiveItem?: { factors?: NutritiveFactor[] };
};

export type MenuDay = {
  date: string | number;
  meals?: AromiMeal[];
  data?: { mealOptions?: Array<{ rows?: PowerestaRow[] }> };
};

type AnalysisResponse = {
  error?: string;
  freeAnalysesRemaining?: number | null;
  menuResults?: Record<string, number>;
  notFound?: string[];
};

type ServingOption = {
  id: string;
  label: string;
  grams: number;
};

const GRAMS_OPTION: ServingOption = { id: "g", label: "g", grams: 1 };

function getServingOptions(foodName: string): ServingOption[] {
  const name = foodName.toLocaleLowerCase("fi-FI");
  const options = (...items: ServingOption[]) => [GRAMS_OPTION, ...items];

  if (/banaan/.test(name)) {
    return options(
      { id: "banana-small", label: "Banaani, pieni (90 g)", grams: 90 },
      { id: "banana-medium", label: "Banaani, keskikokoinen (120 g)", grams: 120 },
      { id: "banana-large", label: "Banaani, iso (150 g)", grams: 150 },
    );
  }

  if (/keitto|liemi/.test(name)) {
    return options(
      { id: "ladle-medium", label: "Keittokauha, keskikokoinen (250 g)", grams: 250 },
      { id: "ladle-large", label: "Keittokauha, iso (350 g)", grams: 350 },
      { id: "soup-bowl", label: "Lautasellinen (400 g)", grams: 400 },
    );
  }

  if (/puuro/.test(name)) {
    return options(
      { id: "porridge-ladle", label: "Kauhallinen (200 g)", grams: 200 },
      { id: "porridge-bowl", label: "Lautasellinen (300 g)", grams: 300 },
    );
  }

  if (/leip|sämpyl|näkki|rieska/.test(name)) {
    return options(
      { id: "bread-slice", label: "Viipale (30 g)", grams: 30 },
      { id: "crispbread", label: "Näkkileipä (12 g)", grams: 12 },
      { id: "bread-roll", label: "Sämpylä (60 g)", grams: 60 },
    );
  }

  if (/levite|kasvirasva|voi|margariini|ketsuppi|sinappi|salaatinkastike|majoneesi/.test(name)) {
    return options(
      { id: "teaspoon", label: "Teelusikallinen (5 g)", grams: 5 },
      { id: "tablespoon", label: "Ruokalusikallinen (15 g)", grams: 15 },
      { id: "sauce-ladle", label: "Kastikekauhallinen (100 g)", grams: 100 },
    );
  }

  if (/kastike|stroganoff|höystö/.test(name)) {
    return options(
      { id: "main-sauce-small", label: "Kauhallinen, pieni (100 g)", grams: 100 },
      { id: "main-sauce-medium", label: "Kauhallinen, keskikokoinen (150 g)", grams: 150 },
      { id: "main-sauce-large", label: "Kauhallinen, iso (200 g)", grams: 200 },
    );
  }

  if (/maito|piimä|mehu|juoma|vesi|kaakao/.test(name)) {
    return options(
      { id: "decilitre", label: "Desilitra (100 g)", grams: 100 },
      { id: "glass-small", label: "Lasi, pieni (150 g)", grams: 150 },
      { id: "glass-medium", label: "Lasi, keskikokoinen (200 g)", grams: 200 },
    );
  }

  if (/salaat|raaste|kasvislisäke/.test(name)) {
    return options(
      { id: "serving-spoon", label: "Tarjoilulusikallinen (60 g)", grams: 60 },
      { id: "salad-small", label: "Annos, pieni (100 g)", grams: 100 },
      { id: "salad-medium", label: "Annos, keskikokoinen (150 g)", grams: 150 },
    );
  }

  if (/laatikko|lasagne|risotto|pata|muhennos/.test(name)) {
    return options(
      { id: "main-small", label: "Annos, pieni (200 g)", grams: 200 },
      { id: "main-medium", label: "Annos, keskikokoinen (300 g)", grams: 300 },
      { id: "main-large", label: "Annos, iso (400 g)", grams: 400 },
    );
  }

  if (/riisi|pasta|makaroni|peruna|nuudeli|couscous|ohra/.test(name)) {
    return options(
      { id: "side-spoon", label: "Tarjoilulusikallinen (80 g)", grams: 80 },
      { id: "side-small", label: "Lisäke, pieni annos (120 g)", grams: 120 },
      { id: "side-medium", label: "Lisäke, keskikokoinen (180 g)", grams: 180 },
    );
  }

  if (/pyörykk|pull|nugget|kalapuik|nakki|makkara|pihvi/.test(name)) {
    return options(
      { id: "piece-small", label: "Kappale, pieni (30 g)", grams: 30 },
      { id: "piece-medium", label: "Kappale, keskikokoinen (60 g)", grams: 60 },
      { id: "piece-large", label: "Kappale, iso (100 g)", grams: 100 },
    );
  }

  if (/omena|appelsiini|mandariini|päärynä|hedelmä/.test(name)) {
    return options(
      { id: "fruit-small", label: "Hedelmä, pieni (100 g)", grams: 100 },
      { id: "fruit-medium", label: "Hedelmä, keskikokoinen (150 g)", grams: 150 },
      { id: "fruit-large", label: "Hedelmä, iso (200 g)", grams: 200 },
    );
  }

  if (/kurkku|tomaatti|paprika|kaali|porkkana|punajuuri|maissi|herne|vihannes|juures/.test(name)) {
    return options(
      { id: "vegetable-small", label: "Lisäke, pieni (30 g)", grams: 30 },
      { id: "vegetable-medium", label: "Lisäke, keskikokoinen (60 g)", grams: 60 },
      { id: "vegetable-large", label: "Lisäke, iso (100 g)", grams: 100 },
    );
  }

  return options(
    { id: "portion-small", label: "Annos, pieni (200 g)", grams: 200 },
    { id: "portion-medium", label: "Annos, keskikokoinen (300 g)", grams: 300 },
    { id: "portion-large", label: "Annos, iso (400 g)", grams: 400 },
  );
}

type ServingDropdownProps = {
  foodName: string;
  options: ServingOption[];
  value: string;
  onChange: (value: string) => void;
};

function ServingDropdown({ foodName, options, value, onChange }: ServingDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const selectedOption = options.find((option) => option.id === value) || GRAMS_OPTION;

  useEffect(() => {
    if (!isOpen) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!dropdownRef.current?.contains(event.target as Node)) setIsOpen(false);
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [isOpen]);

  return (
    <div className={`serving-dropdown ${isOpen ? "is-open" : ""}`} ref={dropdownRef}>
      <button
        type="button"
        className={`serving-trigger ${selectedOption.id === "g" ? "is-default" : ""}`}
        aria-label={`${foodName}, annoskoko: ${selectedOption.label}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setIsOpen(false);
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setIsOpen(true);
          }
        }}
      >
        <span>{selectedOption.label}</span>
        <svg className="serving-chevron" viewBox="0 0 12 8" aria-hidden="true">
          <path d="m1 1.5 5 5 5-5" />
        </svg>
      </button>

      {isOpen && (
        <div className="serving-menu" role="listbox" aria-label={`${foodName}, annoskoot`}>
          {options.map((option) => (
            <button
              type="button"
              role="option"
              aria-selected={option.id === selectedOption.id}
              className={`serving-option ${option.id === selectedOption.id ? "is-selected" : ""}`}
              key={option.id}
              onClick={() => {
                onChange(option.id);
                setIsOpen(false);
              }}
            >
              <span>{option.label}</span>
              {option.id === selectedOption.id && (
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="m3 8.5 3 3 7-7" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function useCountUp(end: number, duration: number = 800) {
  const [count, setCount] = useState(0);
  const countRef = useRef(0);

  useEffect(() => {
    let startTimestamp: number | null = null;
    let animationFrame: number;
    const startValue = countRef.current;
    
    if (startValue === end) return;
    
    const step = (timestamp: number) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const progress = Math.min((timestamp - startTimestamp) / duration, 1);
      
      const ease = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      const nextCount = Math.round(startValue + (end - startValue) * ease);
      countRef.current = nextCount;
      setCount(nextCount);
      
      if (progress < 1) {
        animationFrame = window.requestAnimationFrame(step);
      } else {
        countRef.current = end;
        setCount(end);
      }
    };
    
    animationFrame = window.requestAnimationFrame(step);
    
    return () => {
      if (animationFrame) window.cancelAnimationFrame(animationFrame);
    };
  }, [duration, end]);

  return count;
}

type Props = {
  schoolId: string;
  schoolName: string;
  initialMenu?: MenuDay[];
};

export default function MenuViewer({ schoolId, schoolName, initialMenu }: Props) {
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  const [activeMenuData, setActiveMenuData] = useState<MenuDay[] | null>(initialMenu ?? null);
  const menuSnapshotRef = useRef(JSON.stringify(initialMenu ?? null));
  const [isLoadingMenu, setIsLoadingMenu] = useState(!initialMenu);
  const [menuError, setMenuError] = useState(false);
  const [menuRequestVersion, setMenuRequestVersion] = useState(0);
  
  const [currentDateIndex, setCurrentDateIndex] = useState<number>(0);
  const [aiInput, setAiInput] = useState("");
  const [uploadedImageData, setUploadedImageData] = useState<string | null>(null);
  const [isPreparingImage, setIsPreparingImage] = useState(false);
  const imageRequestRef = useRef(0);
  const hasRestoredSessionRef = useRef(false);
  
  // Persist AI input state across OAuth redirects
  useEffect(() => {
    const animationFrame = window.requestAnimationFrame(() => {
      let savedInput: string | null = null;
      let savedImage: string | null = null;
      try { savedInput = sessionStorage.getItem("aiInput"); savedImage = sessionStorage.getItem("aiImage"); } catch { /* Private browsing may block storage. */ }
      if (savedInput) setAiInput(savedInput);
      
      if (savedImage) setUploadedImageData(savedImage);
      hasRestoredSessionRef.current = true;
    });

    return () => window.cancelAnimationFrame(animationFrame);
  }, []);

  useEffect(() => {
    if (!hasRestoredSessionRef.current) return;
    if (typeof window !== "undefined") {
      try { sessionStorage.setItem("aiInput", aiInput); } catch { /* Keep in memory. */ }
    }
  }, [aiInput]);

  useEffect(() => {
    if (!hasRestoredSessionRef.current) return;
    if (typeof window !== "undefined") {
      if (uploadedImageData) {
        try {
          sessionStorage.setItem("aiImage", uploadedImageData);
        } catch {
          console.warn("Could not save image to sessionStorage (likely too large)");
        }
      } else {
        try { sessionStorage.removeItem("aiImage"); } catch { /* Keep in memory. */ }
      }
    }
  }, [uploadedImageData]);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const aiAbortControllerRef = useRef<AbortController | null>(null);
  const analysisVersionRef = useRef(0);
  const authUserIdRef = useRef<string | null>(null);
  const checkoutReturnRef = useRef<string | null>(null);
  const cancelPendingAnalysis = () => {
    analysisVersionRef.current++;
    aiAbortControllerRef.current?.abort();
    aiAbortControllerRef.current = null;
    setIsAnalyzing(false);
  };

  useEffect(() => () => {
    analysisVersionRef.current++;
    aiAbortControllerRef.current?.abort();
    imageRequestRef.current++;
  }, []);

  const [alertMsg, setAlertMsg] = useState<string | null>(null);
  const [confirmData, setConfirmData] = useState<{ msg: string; onConfirm: () => void } | null>(null);
  const [isHeaderScrolled, setIsHeaderScrolled] = useState(false);
  const [isDateMenuOpen, setIsDateMenuOpen] = useState(false);

  const [foodQuantities, setFoodQuantities] = useState<Record<number, string>>({});
  const [foodServingUnits, setFoodServingUnits] = useState<Record<number, string>>({});

  const [user, setUser] = useState<User | null>(null);
  const [hasSubscription, setHasSubscription] = useState<boolean | null>(null);
  const [freeAnalysesUsed, setFreeAnalysesUsed] = useState<number>(0);
  const [authTrial, setAuthTrial] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [openFaqSettings, setOpenFaqSettings] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const supabase = useMemo(() => createClient(), []);

  const checkSubscription = useCallback(async (userId: string) => {
    const { data, error } = await supabase.from('subscriptions').select('status, free_analyses_used').eq('user_id', userId).maybeSingle();
    if (error || authUserIdRef.current !== userId) return;
    setHasSubscription(data?.status === 'active');
    setFreeAnalysesUsed(data?.free_analyses_used || 0);
  }, [supabase]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      authUserIdRef.current = session?.user.id ?? null;
      setUser(session?.user ?? null);
      identifyAnalyticsUser(session?.user.id ?? null);
      if (session?.user) checkSubscription(session.user.id);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (event === "SIGNED_IN" || event === "INITIAL_SESSION") {
          authUserIdRef.current = session?.user.id ?? null;
          setUser(session?.user ?? null);
          identifyAnalyticsUser(session?.user.id ?? null);
          if (session?.user) {
            try {
              if (sessionStorage.getItem("kr_sign_in_started")) {
                trackFunnel("sign_in_completed");
                sessionStorage.removeItem("kr_sign_in_started");
              }
            } catch { /* Optional analytics. */ }
          }
          setIsAuthModalOpen(false);
          if (session?.user) {
            // Start database work after the synchronous auth notification returns.
            const userId = session.user.id;
            window.setTimeout(() => { if (authUserIdRef.current === userId) void checkSubscription(userId); }, 0);
          }
          // Close the window if it's the OAuth popup
          if (typeof window !== "undefined" && window.name === 'GoogleLogin') {
            window.close();
          }
        } else if (event === "SIGNED_OUT") {
          authUserIdRef.current = null;
          analysisVersionRef.current++;
          aiAbortControllerRef.current?.abort();
          setIsAnalyzing(false);
          imageRequestRef.current++;
          setIsPreparingImage(false);
          setUser(null);
          identifyAnalyticsUser(null);
          setAiInput("");
          setUploadedImageData(null);
          setFoodQuantities({});
          try { sessionStorage.removeItem("aiInput"); sessionStorage.removeItem("aiImage"); } catch { /* Storage can be blocked. */ }
          setFreeAnalysesUsed(0);
          setHasSubscription(false);
        }
      }
    );
    return () => subscription.unsubscribe();
  }, [checkSubscription, supabase]);

  const signedInUserId = user?.id;
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get("checkout");
    if (checkout === "success" || checkout === "canceled") checkoutReturnRef.current = checkout;
    if (!checkoutReturnRef.current) return;
    // Keep the result until the asynchronous initial session has arrived.
    if (checkoutReturnRef.current === "success" && !signedInUserId) return;
    const result = checkoutReturnRef.current;
    checkoutReturnRef.current = null;
    trackFunnel("checkout_returned", { result });
    params.delete("checkout");
    window.history.replaceState(null, "", window.location.pathname + (params.size ? `?${params}` : "") + window.location.hash);
    if (result === "success" && signedInUserId) {
      let attempts = 0;
      const timer = window.setInterval(() => {
        void checkSubscription(signedInUserId);
        if (++attempts >= 6) window.clearInterval(timer);
      }, 2000);
      return () => window.clearInterval(timer);
    }
  }, [signedInUserId, checkSubscription]);

  const openAiTrial = (source: "gift" | "card" | "analysis" = "analysis") => {
    setIsProfileMenuOpen(false);
    if (!user) {
      trackFunnel("trial_offer_opened", { source });
      setAuthTrial(true);
      setIsAuthModalOpen(true);
    } else if (hasSubscription === false && freeAnalysesUsed >= 3) {
      trackFunnel("upgrade_opened", { source });
      setOpenFaqSettings(false);
      setIsSettingsOpen(true);
    } else {
      document.getElementById("ai-analysis")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // Save school choice to localStorage so homepage can redirect
  useEffect(() => {
    if (typeof window !== "undefined") {
      try { localStorage.setItem("kr_school_id", schoolId); } catch { /* Browsing still works without storage. */ }
    }
  }, [schoolId]);

  const dateMenuRef = useRef<HTMLDivElement>(null);
  const dateDropdownRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const animationFrame = window.requestAnimationFrame(() => {
      let storedTheme: string | null = null;
      try { storedTheme = localStorage.getItem("kr_theme"); } catch { /* Use default. */ }
      const savedTheme = storedTheme === "light" ? "light" : "dark";
      setTheme(savedTheme);
      document.documentElement.setAttribute("data-theme", savedTheme);
    });

    return () => window.cancelAnimationFrame(animationFrame);
  }, []);

  // Fetch menu data when school changes
  useEffect(() => {
    let cancelled = false;

    fetch(`/api/menu?school=${encodeURIComponent(schoolId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Menu API returned ${res.status}`);
        return res.json() as Promise<unknown>;
      })
      .then((data: unknown) => {
        if (!cancelled) {
          if (!Array.isArray(data)) throw new Error("Menu API returned invalid data");
          const snapshot = JSON.stringify(data);
          if (snapshot !== menuSnapshotRef.current) {
            analysisVersionRef.current++;
            aiAbortControllerRef.current?.abort();
            setIsAnalyzing(false);
            setCurrentDateIndex(0);
            setFoodQuantities({});
            setFoodServingUnits({});
            menuSnapshotRef.current = snapshot;
          }
          setActiveMenuData(data as MenuDay[]);
          setMenuError(false);
          setIsLoadingMenu(false);
        }
      })
      .catch(err => {
        console.error("Menu fetch error:", err);
        if (!cancelled) {
          setActiveMenuData(null);
          setMenuError(true);
          setIsLoadingMenu(false);
        }
      });
    
    return () => { cancelled = true; };
  }, [initialMenu, menuRequestVersion, schoolId]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dateMenuRef.current &&
        !dateMenuRef.current.contains(event.target as Node) &&
        dateDropdownRef.current &&
        !dateDropdownRef.current.contains(event.target as Node)
      ) {
        setIsDateMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const toggleTheme = () => {
    const newTheme = theme === "light" ? "dark" : "light";
    setTheme(newTheme);
    document.documentElement.setAttribute("data-theme", newTheme);
    try { localStorage.setItem("kr_theme", newTheme); } catch { /* Keep in memory. */ }
    vibrateHaptic(50);
  };

  const vibrateHaptic = (pattern: number | number[] = 50) => {
    if (navigator.vibrate) {
      try {
        navigator.vibrate(pattern);
      } catch {}
    }
  };

  const mealData: MealData[] = useMemo(() => {
    if (!activeMenuData || !activeMenuData[currentDateIndex]) return [];
    
    const dayData = activeMenuData[currentDateIndex];
    const items: MealData[] = [];

    // Aromi parsing (Helsinki schools)
    if (dayData?.meals) {
      dayData.meals.forEach((meal) => {
        if (meal.dishes) {
          meal.dishes.forEach((dish) => {
            items.push({
              name: dish.name || 'Tuntematon',
              kcal: meal.macros?.kcal || 0,
              p: meal.macros?.p || 0,
              h: meal.macros?.h || 0,
              r: meal.macros?.r || 0,
            });
          });
        }
      });
    }
    // Poweresta parsing
    else if (dayData?.data?.mealOptions) {
      dayData.data.mealOptions.forEach((option) => {
        if (option.rows) {
          option.rows.forEach((row) => {
            const factors = row.nutritiveItem?.factors || [];
            const getVal = (lbl: string, isK: boolean = false) => {
              const f = factors.find(
                (fact) =>
                  fact.nutritiveFactorNames?.[0]?.name === (isK ? "Energia" : lbl) &&
                  (!isK || fact.values?.[0]?.value100?.includes("kcal"))
              );
              if (!f) return 0;
              const valStr = f.values?.[0]?.value100;
              if (!valStr) return 0;
              if (isK) {
                const match = valStr.match(/([\d,.]+)\s*kcal/i);
                if (match) return parseFloat(match[1].replace(',', '.'));
              }
              const match = valStr.match(/([\d,.]+)/);
              return match ? parseFloat(match[1].replace(',', '.')) : 0;
            };
            items.push({
              name: (row.names?.[0]?.name || 'Tuntematon').replace(/:$/, ''),
              kcal: getVal("Energia", true),
              p: getVal("Proteiini"),
              h: getVal("Hiilihydraatit"),
              r: getVal("Rasva"),
            });
          });
        }
      });
    }

    if (items.length === 0) return [];

    const extraItems = [
      { name: "Kasvirasva", kcal: 540, p: 0.1, h: 0.5, r: 60 },
      { name: "Rasvaton maito", kcal: 33, p: 3.3, h: 4.8, r: 0 },
      { name: "Maito", kcal: 46, p: 3.3, h: 4.8, r: 1.5 },
      { name: "Piimä", kcal: 33, p: 3.3, h: 4.8, r: 0 },
      { name: "Ketsuppi", kcal: 110, p: 1.5, h: 25, r: 0 },
      { name: "Sinappi", kcal: 150, p: 5.5, h: 15, r: 5 },
      { name: "Thousand island salaatinkastike", kcal: 370, p: 1, h: 10, r: 35 },
      { name: "Koulunäkki", kcal: 360, p: 10, h: 60, r: 2.5 },
      { name: "Koulu kuntonäkki", kcal: 360, p: 10, h: 60, r: 2.5 },
    ];
    
    return [...items, ...extraItems];
  }, [activeMenuData, currentDateIndex]);

  const missingNutrition = (item: MealData) => !/^(vesi|water)$/i.test(item.name) && item.kcal === 0 && item.p === 0 && item.h === 0 && item.r === 0;
  const selectedNutritionMissing = mealData.some((item, i) => missingNutrition(item) && Number(foodQuantities[i]) > 0);
  const aiAccessBlocked = !user || (hasSubscription === false && freeAnalysesUsed >= 3);

  let totalKcal = 0;
  let totalP = 0;
  let totalH = 0;
  let totalR = 0;

  mealData.forEach((item, i) => {
    const parsedAmount = parseFloat(foodQuantities[i] || "0");
    const amount = Number.isFinite(parsedAmount) ? Math.max(0, parsedAmount) : 0;
    const servingOptions = getServingOptions(item.name);
    const selectedServing = servingOptions.find((option) => option.id === (foodServingUnits[i] || "g")) || GRAMS_OPTION;
    const grams = amount * selectedServing.grams;
    if (grams > 0) {
      totalKcal += (grams * item.kcal) / 100;
      totalP += (grams * item.p) / 100;
      totalH += (grams * item.h) / 100;
      totalR += (grams * item.r) / 100;
    }
  });

  const rtK = Math.round(totalKcal);
  const rtP = Math.round(totalP);
  const rtH = Math.round(totalH);
  const rtR = Math.round(totalR);

  const animK = useCountUp(rtK);
  const animP = useCountUp(rtP);
  const animH = useCountUp(rtH);
  const animR = useCountUp(rtR);

  const handleDateChange = (idx: number) => {
    cancelPendingAnalysis();
    setCurrentDateIndex(idx);
    setFoodQuantities({});
    setFoodServingUnits({});
    setIsDateMenuOpen(false);
  };

  const handleServingChange = (index: number, foodName: string, nextServingId: string) => {
    const servingOptions = getServingOptions(foodName);
    const nextServing = servingOptions.find((option) => option.id === nextServingId) || GRAMS_OPTION;

    setFoodServingUnits((current) => ({ ...current, [index]: nextServing.id }));
    vibrateHaptic(10);
  };

  const handlePreviewImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const request = ++imageRequestRef.current;
    setUploadedImageData(null);
    setIsPreparingImage(true);
    try {
      const dataUrl = await prepareAnalysisImage(file);
      if (request === imageRequestRef.current) setUploadedImageData(dataUrl);
    } catch (error: unknown) {
      if (request === imageRequestRef.current) {
        setAlertMsg(error instanceof Error ? error.message : "Kuvan käsittely epäonnistui. Yritä uudelleen.");
      }
    } finally {
      if (request === imageRequestRef.current) setIsPreparingImage(false);
    }
  };

  const removeImage = () => {
    imageRequestRef.current++;
    setIsPreparingImage(false);
    setUploadedImageData(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    vibrateHaptic(20);
  };

  const runAI = async () => {
    if (isPreparingImage || isAnalyzing) return;
    if (!user) { openAiTrial(); return; }
    if (!aiInput.trim() && !uploadedImageData) { setAlertMsg("Lisää kuva tai kuvaile annoksesi ensin."); return; }
    if (!mealData.length) { setAlertMsg("Valitse ensin päivä, jolle on saatavilla ruokalista."); return; }
    trackFunnel("ai_analysis_started", { input_type: uploadedImageData ? "photo" : "text" });
    setIsAnalyzing(true);
    const analysisVersion = ++analysisVersionRef.current;
    const controller = new AbortController();
    aiAbortControllerRef.current = controller;

    try {
      let imageData = null;
      let mimeType = null;
      
      if (uploadedImageData) {
        const preparedImage = await prepareSavedAnalysisImage(uploadedImageData);
        if (analysisVersion !== analysisVersionRef.current) return;
        setUploadedImageData(preparedImage);
        mimeType = "image/jpeg";
        imageData = preparedImage.split(",")[1];
      }

      const resp = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...analyticsHeaders() },
        body: JSON.stringify({ 
          text: aiInput, 
          imageData, 
          mimeType,
          menuItems: mealData.map((m) => m.name)
        }),
        signal: controller.signal,
      });

      if (resp.status === 413) {
        throw new Error("Kuva on liian suuri lähetettäväksi. Valitse kuva uudelleen, jotta se pienennetään.");
      }
      const d = await resp.json() as AnalysisResponse;
      if (analysisVersion !== analysisVersionRef.current) return;
      if (!resp.ok) {
        if (resp.status === 401) { setIsAuthModalOpen(true); }
        if (resp.status === 403) {
          setHasSubscription(false);
          setFreeAnalysesUsed(3);
        }
        throw new Error(d.error || "Tekoäly ei osannut analysoida kuvaa tai tekstiä kunnolla.");
      }

      if (d.freeAnalysesRemaining !== undefined && d.freeAnalysesRemaining !== null) {
        setFreeAnalysesUsed(3 - d.freeAnalysesRemaining);
      }

      const results = d;

      let anyFound = false;
      const newQuantities = { ...foodQuantities };
      const newServingUnits = { ...foodServingUnits };

      if (results.menuResults) {
        const menuResults = results.menuResults;
        mealData.forEach((item, i) => {
          const val = menuResults[item.name] || 0;
          if (val > 0) {
            newQuantities[i] = val.toString();
            newServingUnits[i] = "g";
            anyFound = true;
          }
        });
        setFoodQuantities(newQuantities);
        setFoodServingUnits(newServingUnits);
      }

      if (anyFound) {
        vibrateHaptic([100, 50, 100]);
        if (results.notFound && results.notFound.length > 0) {
          setAlertMsg('Analyysi valmis!\n\nSeuraavia ruokia ei löytynyt valikosta ja ne jätettiin pois:\n' + results.notFound.join(', '));
        }
      } else {
        vibrateHaptic([200, 100, 200]);
        let msg = "Kuvasta tai tekstistä ei tunnistettu yhtään ruokaa joka kuuluisi koulun valikkoon.";
        if (results.notFound && results.notFound.length > 0) {
          msg += "\n\nTekoäly kuitenkin löysi seuraavia asioita:\n" + results.notFound.join(', ');
        }
        setAlertMsg(msg);
      }
      removeImage();
    } catch (error: unknown) {
      if (analysisVersion !== analysisVersionRef.current) return;
      if (error instanceof DOMException && error.name === "AbortError") {
        setIsAnalyzing(false);
        return;
      }
      let msg = error instanceof Error ? error.message : "Analysointi epäonnistui.";
      if (msg.includes("is not an object") || msg.includes("undefined")) {
        msg = "Analysointi epäonnistui yhteysvirheen tai tekstin kuvailun puutteen takia. Kokeile uudelleen!";
      }
      trackFunnel("ai_analysis_failed");
      setAlertMsg(msg);
    }
    if (analysisVersion === analysisVersionRef.current) setIsAnalyzing(false);
  };

  const confirmCancelAnalysis = () => {
    setConfirmData({
      msg: "Haluatko varmasti perua analyysin?",
      onConfirm: () => {
        if (aiAbortControllerRef.current) {
          aiAbortControllerRef.current.abort();
        }
      },
    });
  };

  let formattedDateLabel = isLoadingMenu ? "LADATAAN..." : menuError ? "LATAUSVIRHE" : "EI TIETOJA";
  const formatMenuDate = (date: string | number) => new Intl.DateTimeFormat("fi-FI", {
    timeZone: "Europe/Helsinki", weekday: "long", day: "numeric", month: "long",
  }).format(new Date(date)).toLocaleUpperCase("fi-FI");
  const selectedDay = activeMenuData?.[currentDateIndex] ?? activeMenuData?.[0];
  if (selectedDay) formattedDateLabel = formatMenuDate(selectedDay.date);

  // Handle Swipe logic
  const touchStartX = useRef(0);
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.changedTouches[0].screenX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const touchEndX = e.changedTouches[0].screenX;
    if (!activeMenuData) return;
    
    if (touchEndX < touchStartX.current - 70) {
      if (currentDateIndex < activeMenuData.length - 1) {
        cancelPendingAnalysis();
        vibrateHaptic(40);
        setCurrentDateIndex(currentDateIndex + 1);
        setFoodQuantities({});
        setFoodServingUnits({});
      }
    } else if (touchEndX > touchStartX.current + 70) {
      if (currentDateIndex > 0) {
        cancelPendingAnalysis();
        vibrateHaptic(40);
        setCurrentDateIndex(currentDateIndex - 1);
        setFoodQuantities({});
        setFoodServingUnits({});
      }
    }
  };

  return (
    <>
      {alertMsg && (
        <div id="custom-alert-overlay" style={{ display: "flex" }}>
          <div className="custom-alert-box">
            <div className="custom-alert-msg">{alertMsg}</div>
            <button className="custom-alert-btn" onClick={() => setAlertMsg(null)}>Selvä</button>
          </div>
        </div>
      )}

      {confirmData && (
        <div id="custom-confirm-overlay" style={{ display: "flex", position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", backdropFilter: "blur(10px)", zIndex: 5000, alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div className="custom-alert-box">
            <div className="custom-alert-msg">{confirmData.msg}</div>
            <div style={{ display: "flex", width: "100%" }}>
              <button className="custom-alert-btn" style={{ flex: 1, borderRight: "var(--ios-border)" }} onClick={() => setConfirmData(null)}>Ei</button>
              <button className="custom-alert-btn" style={{ flex: 1, fontWeight: 700 }} onClick={() => { confirmData.onConfirm(); setConfirmData(null); }}>Kyllä</button>
            </div>
          </div>
        </div>
      )}

      <AuthModal trial={authTrial} isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />
      {isSettingsOpen && (
        <SettingsModal
          isOpen
          onClose={() => setIsSettingsOpen(false)}
          theme={theme}
          toggleTheme={toggleTheme}
          user={user}
          hasSubscription={hasSubscription}
          defaultOpenFaq={openFaqSettings}
        />
      )}

      <header className={isHeaderScrolled ? "scrolled" : ""}>
        <div style={{ position: "absolute", inset: 0, maxWidth: 414, margin: "0 auto", pointerEvents: "none" }}>
          
          <div id="header-actions">
            {!hasSubscription && (
              <button className="ai-gift-button" onClick={() => openAiTrial("gift")}
                aria-label={!user ? "Kokeile 3 AI-analyysiä ilmaiseksi" : freeAnalysesUsed >= 3 ? "Tutustu Pro-tilaukseen" : `${3 - freeAnalysesUsed} ilmaista AI-analyysiä jäljellä`}>
                <span aria-hidden="true">🎁</span>
              </button>
            )}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, position: "relative" }}>
              <button 
                aria-label="Avaa käyttäjävalikko"
                aria-expanded={isProfileMenuOpen}
                id="auth-btn" 
                onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)} 
                style={{ background: "var(--tertiary-bg)", border: "var(--ios-border)", color: "var(--text)", fontWeight: 600, fontSize: 14, cursor: "pointer", padding: (user?.user_metadata?.avatar_url || user?.user_metadata?.picture) ? "0" : "8px 14px", borderRadius: (user?.user_metadata?.avatar_url || user?.user_metadata?.picture) ? "50%" : 22, display: "flex", alignItems: "center", gap: 6, transition: "0.2s" }}
              >
                {(user?.user_metadata?.avatar_url || user?.user_metadata?.picture) ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={user.user_metadata.avatar_url || user.user_metadata.picture} alt="Profile" style={{ width: 38, height: 38, borderRadius: "50%", objectFit: "cover", display: "block" }} />
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                    <circle cx="12" cy="7" r="4"></circle>
                  </svg>
                )}
                {!user && <span className="auth-btn-text">Kirjaudu</span>}
              </button>
              {user && (
                <span className="auth-status-label" style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", color: hasSubscription ? "var(--accent)" : "var(--text-dim)", letterSpacing: 0.5 }}>
                  {hasSubscription ? "Pro" : "Ilmainen"}
                </span>
              )}
            </div>

            {isProfileMenuOpen && (
              <>
                <div style={{ position: "fixed", inset: 0, zIndex: 2999 }} onClick={() => setIsProfileMenuOpen(false)} />
                <div className="profile-dropdown">
                  {user ? (
                    <div className="profile-dropdown-item" onClick={() => { setIsProfileMenuOpen(false); supabase.auth.signOut(); }} style={{ color: "#ff453a" }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                        <polyline points="16 17 21 12 16 7"></polyline>
                        <line x1="21" y1="12" x2="9" y2="12"></line>
                      </svg>
                      Kirjaudu ulos
                    </div>
                  ) : (
                    <div className="profile-dropdown-item" onClick={() => { setIsProfileMenuOpen(false); setAuthTrial(false); setIsAuthModalOpen(true); }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path>
                        <polyline points="10 17 15 12 10 7"></polyline>
                        <line x1="15" y1="12" x2="3" y2="12"></line>
                      </svg>
                      Kokeile ilmaiseksi
                    </div>
                  )}
                  <div className="profile-dropdown-item" onClick={() => { setOpenFaqSettings(false); setIsProfileMenuOpen(false); setIsSettingsOpen(true); }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="3"></circle>
                      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                    </svg>
                    Asetukset
                  </div>
                </div>
              </>
            )}
          </div>
          
        </div>
        <div className="header-content" style={{ position: "relative" }}>
          <div className="header-titles">
            <div style={{ position: "relative" }}>
              <div className="date-dropdown" ref={dateDropdownRef} onClick={() => setIsDateMenuOpen(!isDateMenuOpen)}>
                <span>{formattedDateLabel}</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="6 9 12 15 18 9"></polyline>
                </svg>
              </div>
              
              <div ref={dateMenuRef} className="custom-date-menu" style={{ display: isDateMenuOpen ? "flex" : "none" }}>
                {activeMenuData && activeMenuData.length > 0 ? (
                  activeMenuData.map((dayData, idx) => {
                    const formatted = formatMenuDate(dayData.date);
                    return (
                      <div 
                        key={idx} 
                        className={`custom-date-item ${idx === currentDateIndex ? 'selected' : ''}`}
                        onClick={() => handleDateChange(idx)}
                      >
                        {formatted}
                      </div>
                    );
                  })
                ) : (
                  <div className="custom-date-item">Ei tietoja</div>
                )}
              </div>
            </div>
            <h1>
              <Link href="/?valitse=1" className="school-header-selector" style={{ textDecoration: "none", color: "inherit" }}>
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" style={{ width: 25, height: 25, color: "var(--accent)", flexShrink: 0 }}>
                  <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" />
                </svg>
                <span style={{ fontSize: 28, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 220 }}>
                  {schoolName}
                </span>
                <svg style={{ width: 20, height: 20, color: "var(--text-dim)", flexShrink: 0 }} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
              </Link>
            </h1>
          </div>
          <div className="sticky-stats" data-nosnippet>
            <div className="s-item"><span className="s-val">{selectedNutritionMissing ? "—" : animK}</span><span className="s-lbl">kcal</span></div>
            <div className="s-item"><span className="s-val" style={{ color: "var(--p)" }}>{selectedNutritionMissing ? "—" : `${animP}g`}</span><span className="s-lbl">P</span></div>
            <div className="s-item"><span className="s-val" style={{ color: "var(--f)" }}>{selectedNutritionMissing ? "—" : `${animR}g`}</span><span className="s-lbl">R</span></div>
            <div className="s-item"><span className="s-val" style={{ color: "var(--c)" }}>{selectedNutritionMissing ? "—" : `${animH}g`}</span><span className="s-lbl">H</span></div>
          </div>
        </div>
      </header>

      <div 
        className="scroll-area" 
        onScroll={(e) => setIsHeaderScrolled((e.target as HTMLDivElement).scrollTop > 180)}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="container">
          <div className={`hero ${isLoadingMenu ? 'skeleton' : ''}`} data-nosnippet>
            <div className="kcal-box">
              <div className="kcal-val">{selectedNutritionMissing ? "—" : animK}</div>
              <div className="kcal-lbl">KCAL</div>
            </div>
            <div className="macro-list">
              <div className="m-row"><span className="m-lbl">PROTEIINI</span><span className="m-val" style={{ color: "var(--p)" }}>{selectedNutritionMissing ? "—" : `${animP}g`}</span></div>
              <div className="m-row"><span className="m-lbl">RASVA</span><span className="m-val" style={{ color: "var(--f)" }}>{selectedNutritionMissing ? "—" : `${animR}g`}</span></div>
              <div className="m-row"><span className="m-lbl">HIILIHYDRAATIT</span><span className="m-val" style={{ color: "var(--c)" }}>{selectedNutritionMissing ? "—" : `${animH}g`}</span></div>
            </div>
          </div>

          {!hasSubscription && (
            <button className="ai-discovery-card" onClick={() => openAiTrial("card")}>
              <span className="ai-discovery-icon" aria-hidden="true">✦</span>
              <span>
                <strong>{user && freeAnalysesUsed >= 3 ? "Jatka AI-analyysiä Prolla" : "Anna tekoälyn arvioida annoksesi"}</strong>
                <b>{!user ? "3 ilmaista kokeilua" : freeAnalysesUsed >= 3 ? "Tutustu Pro-tilaukseen" : `${3 - freeAnalysesUsed} ilmaista analyysiä jäljellä`}</b>
              </span>
              <span aria-hidden="true">›</span>
            </button>
          )}

          {mealData.some(missingNutrition) && <p className="nutrition-notice" role="status">Kaikista ruoista ei ole ravintoarvoja. Jos valitset tällaisen ruoan, kokonaisarvoja ei voida laskea.</p>}
          <div className={`section-label ${isLoadingMenu ? 'skeleton' : ''}`}>Päivän valikko</div>
          <div className={`list-group ${isLoadingMenu ? 'skeleton' : ''}`}>
            {isLoadingMenu ? (
              <>
                <div className="list-item"><div className="skeleton-text"></div></div>
                <div className="list-item"><div className="skeleton-text"></div></div>
                <div className="list-item"><div className="skeleton-text"></div></div>
              </>
            ) : menuError ? (
              <div style={{ textAlign: "center", padding: "40px 20px", color: "var(--text-dim)" }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text)", marginBottom: 8 }}>Ruokalistan lataaminen epäonnistui</div>
                <div style={{ fontSize: 14, marginBottom: 20 }}>Yhteys ruokalistapalveluun katkesi. Kokeile uudelleen.</div>
                <button
                  type="button"
                  className="custom-alert-btn"
                  style={{ width: "auto", minWidth: 140, margin: "0 auto", border: "var(--ios-border)", borderRadius: 14 }}
                  onClick={() => {
                    setIsLoadingMenu(true);
                    setMenuError(false);
                    setMenuRequestVersion((version) => version + 1);
                  }}
                >
                  Yritä uudelleen
                </button>
              </div>
            ) : mealData.length === 0 ? (
              <div style={{ textAlign: "center", padding: "40px 20px", color: "var(--text-dim)" }}>
                  <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: 16, opacity: 0.5 }}>
                      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
                      <polyline points="9 22 9 12 15 12 15 22"></polyline>
                  </svg><br/>
                  <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text)", marginBottom: 8 }}>Ei kouluruokaa tänään!</div>
                  <div style={{ fontSize: 14 }}>Hyvää viikonloppua tai lomaa. Muista syödä hyvin myös kotona!</div>
              </div>
            ) : (
              mealData.map((item, i) => {
                const servingOptions = getServingOptions(item.name);
                const selectedServingId = foodServingUnits[i] || "g";

                return (
                  <div className="list-item" key={i}>
                    <div className="food-name">{item.name}{missingNutrition(item) && <small style={{ display: "block", fontSize: 11, color: "var(--text-dim)" }}>Ravintoarvot puuttuvat</small>}</div>
                    <div className="portion-control">
                      <div className="qty-input">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          aria-label={`${item.name}, määrä`}
                          placeholder="0"
                          value={foodQuantities[i] || ""}
                          onChange={(e) => {
                            vibrateHaptic(10);
                            setFoodQuantities((current) => ({ ...current, [i]: e.target.value }));
                          }}
                          inputMode="decimal"
                        />
                      </div>
                      <ServingDropdown
                        foodName={item.name}
                        options={servingOptions}
                        value={selectedServingId}
                        onChange={(value) => handleServingChange(i, item.name, value)}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className={`section-label ${isLoadingMenu ? 'skeleton' : ''}`} style={{ marginTop: 24 }}>AI-analyysi</div>

          <div id="ai-analysis" className="ai-zone" style={{ position: "relative", overflow: "hidden", minHeight: (!user || (hasSubscription === false && freeAnalysesUsed >= 3)) ? 320 : "auto" }}>
            {(!user || (hasSubscription === false && freeAnalysesUsed >= 3)) && (
              <div style={{
                position: "absolute",
                inset: 0,
                backdropFilter: "blur(4px)",
                WebkitBackdropFilter: "blur(4px)",
                background: "rgba(0,0,0,0.4)",
                zIndex: 10,
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                alignItems: "center",
                gap: 12,
                borderRadius: 24,
                opacity: 1,
                padding: 16,
                textAlign: "center"
              }}>
                <div style={{ background: "rgba(255,255,255,0.1)", padding: 16, borderRadius: "50%", marginBottom: 8 }}>
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--text)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                    <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                  </svg>
                </div>
                <h3 style={{ fontSize: 18, fontWeight: 600, color: "var(--text)", margin: 0 }}>{!user ? "Kokeile AI-analyysiä ilmaiseksi" : "Jatka Pro-tilauksella"}</h3>
                {!user ? (
                  <>
                    <p style={{ fontSize: 14, color: "var(--text-dim)", maxWidth: 250, margin: 0, lineHeight: 1.4 }}>
                      Kuvaa lounaasi tai kuvaile annoksesi. Saat 3 ilmaista analyysiä, jotka arvioivat annosmäärät laskuriin.
                    </p>
                    <button 
                      onClick={() => openAiTrial("analysis")}
                      style={{ background: "var(--text)", color: "var(--bg)", border: "none", padding: "12px 24px", borderRadius: 20, fontWeight: 600, fontSize: 15, cursor: "pointer", marginTop: 8 }}
                    >
                      Kokeile ilmaiseksi
                    </button>
                    <button 
                      onClick={() => { setOpenFaqSettings(true); setIsSettingsOpen(true); }}
                      style={{ background: "transparent", color: "var(--text-dim)", border: "none", textDecoration: "underline", fontSize: 13, cursor: "pointer", marginTop: 4 }}
                    >
                      Lue lisää tekoälyn hyödyistä
                    </button>
                  </>
                ) : (
                  <>
                    <p style={{ fontSize: 14, color: "var(--text-dim)", maxWidth: 250, margin: 0, lineHeight: 1.4 }}>
                      Kolme ilmaista analyysiä on käytetty. Maksullisella Pro-tilauksella voit jatkaa annosten arviointia kuvasta tai tekstistä.
                    </p>
                    <button 
                      onClick={() => { setOpenFaqSettings(false); setIsSettingsOpen(true); }}
                      style={{ background: "var(--accent)", color: "#fff", border: "none", padding: "12px 24px", borderRadius: 20, fontWeight: 600, fontSize: 15, cursor: "pointer", marginTop: 8 }}
                    >
                      Tilaa nyt
                    </button>
                    <button 
                      onClick={() => { setOpenFaqSettings(true); setIsSettingsOpen(true); }}
                      style={{ background: "transparent", color: "var(--text-dim)", border: "none", textDecoration: "underline", fontSize: 13, cursor: "pointer", marginTop: 4 }}
                    >
                      Lue lisää tekoälyn hyödyistä
                    </button>
                  </>
                )}
              </div>
            )}
            
            {(user && !hasSubscription && freeAnalysesUsed < 3) && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 4px 8px 4px", fontSize: 13, fontWeight: 700, color: "var(--accent)" }}>
                <span>{3 - freeAnalysesUsed}/3 jäljellä</span>
                <button 
                  onClick={() => { setOpenFaqSettings(false); setIsSettingsOpen(true); }}
                  style={{ background: "none", border: "none", color: "var(--accent)", textDecoration: "underline", fontWeight: 700, fontSize: 13, cursor: "pointer", padding: 0 }}
                >
                  Tutustu Prohon
                </button>
              </div>
            )}
            <div style={{ position: "relative" }}>
              <textarea
                aria-label="Kuvaile annoksesi"
                disabled={Boolean(aiAccessBlocked)}
                placeholder="Kirjoita mitä söit..." 
                value={aiInput}
                onChange={(e) => {
                  setAiInput(e.target.value);
                  const target = e.target as HTMLTextAreaElement;
                  target.style.height = 'auto';
                  target.style.height = target.scrollHeight + 'px';
                }}
                rows={1}
                style={{ overflow: 'hidden', minHeight: '26px' }}
              ></textarea>
              {(user && hasSubscription) && (
                <button
                  onClick={() => { setOpenFaqSettings(true); setIsSettingsOpen(true); }}
                  style={{ position: "absolute", top: 12, right: 12, background: "transparent", border: "none", color: "var(--text-dim)", cursor: "pointer", padding: 4 }}
                  title="Tietoa tekoälystä"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="16" x2="12" y2="12"></line>
                    <line x1="12" y1="8" x2="12.01" y2="8"></line>
                  </svg>
                </button>
              )}
            </div>
            {uploadedImageData && (
              <div style={{ position: "relative", marginTop: 15 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={uploadedImageData} alt="Ruoka-annoksen esikatselu" style={{ width: "100%", maxHeight: 200, objectFit: "cover", borderRadius: 20, border: "0.5px solid rgba(255,255,255,0.1)" }} />
                <button onClick={removeImage} aria-label="Poista kuva" disabled={Boolean(aiAccessBlocked) || isAnalyzing} style={{ position: "absolute", top: 10, right: 10, background: "rgba(0,0,0,0.6)", backdropFilter: "blur(10px)", color: "white", border: "var(--ios-border)", borderRadius: "50%", width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                </button>
              </div>
            )}
            <div className="ai-toolbar">
              <button className="btn-icon" disabled={Boolean(aiAccessBlocked) || isPreparingImage || isAnalyzing} onClick={() => fileInputRef.current?.click()}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                  <circle cx="12" cy="13" r="4"></circle>
                </svg>
                {isPreparingImage ? "Käsitellään kuvaa…" : "Lisää kuva"}
              </button>
              <input type="file" ref={fileInputRef} accept="image/*,.heic,.heif" disabled={Boolean(aiAccessBlocked) || isPreparingImage || isAnalyzing} style={{ display: "none" }} onChange={handlePreviewImage} />
              
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <button className={`btn-primary ${isAnalyzing ? 'loading' : ''}`} disabled={Boolean(aiAccessBlocked) || isPreparingImage || !mealData.length} onClick={isAnalyzing ? confirmCancelAnalysis : runAI}>Analysoi</button>
              </div>
            </div>
          </div>

          <section className="school-info" aria-labelledby="school-info-title">
            <h2 id="school-info-title">{schoolName} ruokalista ja kouluruoka</h2>
            <p>
              Katso {schoolName} tämän viikon ruokalista ja päivän kouluruoat.
              Valitse syömäsi annokset ja lisää määrät grammoina, niin laskuri
              arvioi aterian kalorit sekä proteiinin, rasvan ja hiilihydraatit.
            </p>
            <p>Ravintoarvot ja annoskoot ovat arvioita. Tekoäly ei korvaa ravitsemusalan ammattilaisen ohjeita.</p>
            <p><Link href="/tietoa">Tietoa laskurista ja Prosta</Link> · <Link href="/tietosuoja">Tietosuoja</Link></p>
          </section>
          
        </div>
      </div>
    </>
  );
}
