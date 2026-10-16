import type { Metadata } from 'next';
import './globals.css';
import Sidebar from '@/components/shell/Sidebar';
import TopBar from '@/components/shell/TopBar';
import { SessionProvider } from '@/lib/session-context';

export const metadata: Metadata = {
  title: 'Stock Registry | Campus IMS',
  description: 'Stock Registry, Asset Management, and Alert System for IITGN Campus Infrastructure',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased font-sans" style={{ background: 'var(--color-page-bg)' }}>
        <SessionProvider>
          <div className="flex h-screen overflow-hidden">
            <Sidebar />
            <div className="flex-1 flex flex-col overflow-hidden lg:ml-56">
              <TopBar />
              <main
                className="flex-1 overflow-y-auto p-4 sm:p-6"
                style={{ background: 'var(--color-page-bg)' }}
              >
                {children}
              </main>
            </div>
          </div>
        </SessionProvider>
      </body>
    </html>
  );
}
