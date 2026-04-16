import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { SessionProvider } from "@/components/layout/SessionProvider";
import { ChatbotWidget } from "@/components/chatbot/ChatbotWidget";
import { countActivePublishedJobs } from "@/lib/server/public-listings";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const activeJobsCount = await countActivePublishedJobs();

  return (
    <SessionProvider>
      <Navbar initialActiveJobsCount={activeJobsCount} />
      <main className="pb-16 md:pb-0">{children}</main>
      <Footer />
      <MobileBottomNav />
      <ChatbotWidget />
    </SessionProvider>
  );
}
