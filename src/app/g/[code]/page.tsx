import { CustomerGallery } from "@/components/CustomerGallery";
export const metadata = { title: "Your gallery" };
export default function Page({ params }: { params: { code: string } }) {
  return <CustomerGallery code={decodeURIComponent(params.code).toLowerCase()} />;
}
