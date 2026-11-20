import type { Metadata } from "next";
import schoolsList from "../../public/schools.json";
import SchoolPicker from "@/components/SchoolPicker";

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
};

export default function Home() {
  return <SchoolPicker schools={schoolsList} />;
}
