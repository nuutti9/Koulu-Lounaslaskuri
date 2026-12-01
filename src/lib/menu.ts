import jamixMenus from '../../public/jamix_menus.json';
import { SCHOOLS, SchoolConfig } from './schools';

type Macros = {
  kcal: number;
  p: number;
  h: number;
  r: number;
};

type JamixCachedMeal = {
  dishes: Array<{ name: string }>;
  macros: Macros;
};

type JamixCachedDay = {
  date: string;
  meals: JamixCachedMeal[];
};

type AromiMenuDish = Pick<JamixCachedMeal, 'dishes'> & {
  macros?: Macros;
  estimatedFrom?: string;
};

type JamixApiResponse = Array<{
  menuTypes?: Array<{
    menuTypeId: number;
    menus?: Array<{
      days?: Array<{
        date: number;
        mealoptions?: Array<{
          menuItems?: Array<{ name: string }>;
        }>;
      }>;
    }>;
  }>;
}>;

type AromiDinerGroup = Record<string, unknown> & {
  SuitabilityDietIds?: unknown[] | null;
};

type AromiDish = {
  DishName?: string;
};

type AromiMeal = {
  MealId?: string;
  Dishes?: AromiDish[];
  dinerGroup?: AromiDinerGroup;
};

type AromiDay = {
  Date?: string;
  DateOffset?: string;
  Meals?: AromiMeal[];
};

type AromiNutrient = {
  NutrientValue?: number;
  NutrientWithPad?: string;
};

type AromiNutrientDish = {
  Dish?: string;
  Nutrients?: AromiNutrient[];
};

const JAMIX_MENU_CACHE = jamixMenus as Record<string, JamixCachedDay[]>;
const EMPTY_MACROS: Macros = { kcal: 0, p: 0, h: 0, r: 0 };
// THL Fineli reference foods per 100 g, used for generic menu names only.
const AROMI_SIDE_ESTIMATES = new Map<string, { estimatedFrom: string; macros: Macros }>([
  ['leipä', { estimatedFrom: 'grahamleipä', macros: { kcal: 220, p: 8, h: 41, r: 1.4 } }], // Fineli 1336
  ['juusto', { estimatedFrom: 'edam', macros: { kcal: 340, p: 26.5, h: 0, r: 25.7 } }], // Fineli 643
  ['tuorepala', { estimatedFrom: 'porkkana', macros: { kcal: 33, p: 0.6, h: 5.6, r: 0.2 } }], // Fineli 300
  ['hedelmä', { estimatedFrom: 'omena', macros: { kcal: 37, p: 0.2, h: 7.7, r: 0 } }], // Fineli 28916
]);
const AROMI_SIDE_ALIASES = new Map([
  ['pehmeä leipä', 'leipä'],
  ['leipää', 'leipä'],
  ['juustoa', 'juusto'],
  ['tuorepalaa', 'tuorepala'],
  ['hedelmää', 'hedelmä'],
]);
const AROMI_API_BASE =
  'https://aromi.hel.fi/AromieMenus/FI/Default/PALKE/KeMenu013/api';
const AROMI_ORG_CULTURE_ID = '4286d1a6-3f4d-469a-8219-a72d3e84b9f1';
const AROMI_HEADERS = {
  Accept: 'application/json',
  'Content-Type': 'application/json',
  'X-Requested-With': 'XMLHttpRequest',
};

const getHelsinkiDate = (date: Date) => {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Helsinki',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });

  const parts = formatter.formatToParts(date);
  const y = parts.find(p => p.type === 'year')?.value;
  const m = parts.find(p => p.type === 'month')?.value;
  const d = parts.find(p => p.type === 'day')?.value;

  return `${y}-${m}-${d}`;
};

const getJamixDate = (date: number) => {
  const value = String(date);
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
};

const getAromiRequestDates = (dates: string[]) => ({
  start: `${dates[0]}T00:00:00.000Z`,
  end: `${dates.at(-1)}T23:59:59.999Z`,
});

const parseAromiMacros = (nutrients: AromiNutrient[] | undefined): Macros | undefined => {
  const values = new Map<string, number>();

  for (const nutrient of nutrients ?? []) {
    const label = nutrient.NutrientWithPad?.replace(/<[^>]+>/g, '').trim();
    if (label && typeof nutrient.NutrientValue === 'number' && Number.isFinite(nutrient.NutrientValue)) {
      values.set(label, nutrient.NutrientValue);
    }
  }

  const kcal = values.get('Energia kcal') ?? values.get('Energia, kcal');
  const p = values.get('Proteiini');
  const h = values.get('Hiilihydraatit');
  const r = values.get('Rasva');
  if ([kcal, p, h, r].every((value) => value === undefined)) return;
  return { kcal: kcal ?? 0, p: p ?? 0, h: h ?? 0, r: r ?? 0 };
};

async function fetchAromiJson<T>(url: URL, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
    ...init,
  });

  if (!response.ok) {
    throw new Error(`Aromi API returned ${response.status}`);
  }

  return response.json() as Promise<T>;
}

async function getAromiMenu(school: SchoolConfig, dates: string[]) {
  const apiBase = school.aromiApiBase ?? AROMI_API_BASE;
  const requestDates = getAromiRequestDates(dates);
  const groupsUrl = new URL(`${apiBase}/GetRestaurantPublicDinerGroups`);
  groupsUrl.searchParams.set('id', school.id);
  groupsUrl.searchParams.set('startDate', requestDates.start);
  groupsUrl.searchParams.set('endDate', requestDates.end);

  const dinerGroups = await fetchAromiJson<AromiDinerGroup[]>(groupsUrl);
  if (!Array.isArray(dinerGroups) || dinerGroups.length === 0) return [];

  const daysByDate = new Map<string, AromiDay>();

  for (const dinerGroup of dinerGroups) {
    const normalizedGroup = {
      ...dinerGroup,
      SuitabilityDietIds: dinerGroup.SuitabilityDietIds ?? [],
    };
    const mealsUrl = new URL(`${apiBase}/Common/Restaurant/RestaurantMeals`);
    mealsUrl.searchParams.set('Id', school.id);
    mealsUrl.searchParams.set('StartDate', requestDates.start);
    mealsUrl.searchParams.set('EndDate', requestDates.end);

    const days = await fetchAromiJson<AromiDay[]>(mealsUrl, {
      method: 'POST',
      headers: AROMI_HEADERS,
      body: JSON.stringify(normalizedGroup),
    });

    for (const day of days) {
      const date = day.Date?.slice(0, 10);
      if (!date || !dates.includes(date)) continue;

      const existing = daysByDate.get(date);
      daysByDate.set(date, {
        Date: day.Date,
        DateOffset: day.DateOffset ?? existing?.DateOffset,
        Meals: [
          ...(existing?.Meals ?? []),
          ...(day.Meals ?? []).map((meal) => ({ ...meal, dinerGroup: normalizedGroup })),
        ],
      });
    }
  }

  const menuDays = await Promise.all(
    [...daysByDate.entries()].map(async ([date, day]) => {
      const dateOffset = day.DateOffset
        ? new Date(day.DateOffset).toISOString()
        : `${date}T00:00:00.000Z`;

      const nutrientMeals = await Promise.all(
        (day.Meals ?? []).map(async (meal): Promise<AromiMenuDish[]> => {
          if (!meal.MealId) return [];

          const nutrientsUrl = new URL(
            `${apiBase}/Common/Restaurant/GetRestaurentMealNutrients`,
          );
          nutrientsUrl.searchParams.set('Id', school.id);
          nutrientsUrl.searchParams.set('StartDateOffset', dateOffset);
          nutrientsUrl.searchParams.set('EndDateOffset', dateOffset);
          nutrientsUrl.searchParams.set('orgCultureId', AROMI_ORG_CULTURE_ID);
          nutrientsUrl.searchParams.set('showNutritional', 'true');
          nutrientsUrl.searchParams.set('mealId', meal.MealId);

          try {
            const dishes = await fetchAromiJson<AromiNutrientDish[]>(nutrientsUrl, {
              method: 'POST',
              headers: AROMI_HEADERS,
              body: JSON.stringify({
                ...meal.dinerGroup,
                SuitabilityDietIds: meal.dinerGroup?.SuitabilityDietIds ?? [],
              }),
            });

            const meals = dishes.flatMap((dish) => {
              if (!dish.Dish) return [];

              const macros = parseAromiMacros(dish.Nutrients);
              const name = dish.Dish.trim().toLowerCase();
              const estimate = !macros && !dish.Nutrients?.length
                ? AROMI_SIDE_ESTIMATES.get(AROMI_SIDE_ALIASES.get(name) ?? name)
                : undefined;
              return [{ dishes: [{ name: dish.Dish }], macros, ...estimate }];
            });

            if (meals.length > 0) return meals;
            throw new Error(`Aromi nutrients were empty for meal ${meal.MealId}`);
          } catch (error) {
            console.error(`Aromi nutrients failed for meal ${meal.MealId}:`, error);
            return (meal.Dishes ?? [])
              .filter((dish) => dish.DishName)
              .map((dish) => ({
                dishes: [{ name: dish.DishName as string }],
              }));
          }
        }),
      );

      const mealsByDish = new Map<string, AromiMenuDish>();
      for (const meal of nutrientMeals.flat()) {
        const dishName = meal.dishes[0]?.name;
        if (!dishName) continue;

        const existing = mealsByDish.get(dishName);
        if (!existing || (meal.macros && (!existing.macros || (existing.estimatedFrom && !meal.estimatedFrom)))) {
          mealsByDish.set(dishName, meal);
        }
      }

      return { date, meals: [...mealsByDish.values()] };
    }),
  );

  return menuDays.sort((first, second) => first.date.localeCompare(second.date));
}

async function getJamixMenu(school: SchoolConfig, dates: string[]) {
  const url = `https://fi.jamix.cloud/apps/menuservice/rest/haku/menu/${school.customer}/${school.kitchen}?lang=fi`;
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });

  if (!response.ok) {
    throw new Error(`Jamix API returned ${response.status}`);
  }

  const json = (await response.json()) as JamixApiResponse;
  const menuType = json[0]?.menuTypes?.find(
    (candidate) => String(candidate.menuTypeId) === school.menu,
  );

  if (!menuType) {
    throw new Error(`Jamix menu type ${school.menu} was not found`);
  }

  const cachedDays = JAMIX_MENU_CACHE[school.id] ?? [];
  const daysByDate = new Map<string, JamixCachedMeal[]>();

  for (const day of menuType.menus?.flatMap((menu) => menu.days ?? []) ?? []) {
    const date = getJamixDate(day.date);
    if (!dates.includes(date)) continue;

    const cachedMeals = cachedDays.find((cachedDay) => cachedDay.date === date)?.meals ?? [];
    const mealsByName = new Map<string, JamixCachedMeal>();

    for (const item of day.mealoptions?.flatMap((option) => option.menuItems ?? []) ?? []) {
      if (mealsByName.has(item.name)) continue;

      const cachedMeal = cachedMeals.find((meal) =>
        meal.dishes.some((dish) => dish.name === item.name),
      );
      mealsByName.set(item.name, {
        dishes: [{ name: item.name }],
        macros: cachedMeal?.macros ?? { ...EMPTY_MACROS },
      });
    }

    daysByDate.set(date, [...mealsByName.values()]);
  }

  return [...daysByDate.entries()]
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([date, meals]) => ({ date, meals }));
}

export async function getMenuForSchool(schoolId: string) {
  const school = SCHOOLS.find(s => s.id === schoolId);
  if (!school) {
    throw new Error('School not found');
  }

  const now = new Date();
  const dates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getTime() + i * 24 * 60 * 60 * 1000);
    return getHelsinkiDate(d);
  });

  let data;
  if (school.provider === 'aromi') {
    data = await getAromiMenu(school, dates);
  } else if (school.provider === 'jamix') {
    data = await getJamixMenu(school, dates);
  } else {
    const datesCsv = dates.join(',');
    const url = `https://api.fi.poweresta.com/publicmenu/dates/${school.customer}/${school.kitchen}/?menu=${school.menu}&dates=${datesCsv}`;
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`Poweresta API returned ${res.status}`);
    data = await res.json();
  }
  return data;
}
