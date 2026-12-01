import { unstable_cache } from "next/cache";
import { getMenuForSchool } from "@/lib/menu";

// Cache the parsed public menu across page/API requests and deployments. The
// Helsinki date is part of the key so yesterday's dates cannot survive midnight.
const getCachedMenu = unstable_cache(
  async (schoolId: string, date: string) => {
    void date;
    const data: unknown = await getMenuForSchool(schoolId);
    if (!Array.isArray(data) || !data.every(day => day && typeof day === "object" &&
      (typeof day.date === "string" || typeof day.date === "number") && Number.isFinite(new Date(day.date).getTime()) &&
      (day.meals == null || (Array.isArray(day.meals) && day.meals.every((meal: { dishes?: unknown }) => meal &&
        (meal.dishes == null || Array.isArray(meal.dishes))))) &&
      (day.data?.mealOptions == null || Array.isArray(day.data.mealOptions)))) {
      throw new Error("Menu provider returned invalid data");
    }
    return data;
  },
  ["public-school-menu-v3"],
  { revalidate: 1800 },
);
export function getCachedSchoolMenu(schoolId: string) {
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Helsinki" }).format(new Date());
  return getCachedMenu(schoolId, date);
}
