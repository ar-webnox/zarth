import { EarthExplorer } from "@/components/globe/EarthExplorer";
import { siteConfig } from "@/lib/config";

const structuredData = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: siteConfig.title,
  description: siteConfig.description,
  url: siteConfig.url,
  applicationCategory: "TravelApplication",
  operatingSystem: "Any",
  browserRequirements: "Requires WebGL",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

export default function HomePage() {
  return (
    <main>
      <h1 className="sr-only">{siteConfig.title}: explore the Earth in 3D</h1>
      <EarthExplorer />
      <script
        type="application/ld+json"
        // Static, server-generated JSON: safe to inline.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
    </main>
  );
}
