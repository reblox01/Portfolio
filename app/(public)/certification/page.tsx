export const dynamic = "force-dynamic";
import SpotlightHero from "@/components/spot-light";
import { Metadata } from "next";
import {
  HydrationBoundary,
  QueryClient,
  dehydrate,
} from "@tanstack/react-query";
import CertificationCardContainer from "./_components/CertificationCardContainer";
import { getAllCertificationsAction } from "@/actions/certification.actions";
import { constructMetadata } from "@/lib/metadata";

export async function generateMetadata(): Promise<Metadata> {
  return constructMetadata({
    path: "/certification",
    defaultTitle: "Certifications",
    defaultDescription: "Professional certifications and achievements of me. Certified expertise in web development, cloud platforms, and modern software engineering."
  });
}
const CertificationPage = async () => {
  const queryClient = new QueryClient();
  await queryClient.prefetchQuery({
    queryKey: ["certifications"],
    queryFn: () => getAllCertificationsAction(true), // publishedOnly = true
  });
  return (
    <>
      <SpotlightHero
        pageName="Certification"
        pageDescription="Elevating skills with certified precision."
      />
      <HydrationBoundary state={dehydrate(queryClient)}>
        <CertificationCardContainer />
      </HydrationBoundary>
    </>
  );
};
export default CertificationPage;
