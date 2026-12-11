import { EventManager } from "@/components/EventManager";
export const metadata = { title: "Manage event" };
export default function Page({ params }: { params: { id: string } }) {
  return <EventManager id={params.id} />;
}
