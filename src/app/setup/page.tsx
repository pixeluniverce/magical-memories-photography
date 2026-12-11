import { SetupWizard } from "@/components/SetupWizard";
export const metadata = { title: "Setup" };
export const dynamic = "force-dynamic";
export default function Page() {
  return <SetupWizard />;
}
