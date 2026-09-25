import type { Metadata } from 'next';
import './globals.css';
import Sidebar from '@/components/shell/Sidebar';
import TopBar from '@/components/shell/TopBar';

export const metadata: Metadata = {
  title: 'Stock Registry | Campus IMS',
  description: 'Stock Registry and Low-Stock Alert System',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased font-sans">
        <div className="flex h-screen overflow-hidden bg-white">
          <Sidebar />
          <div className="flex-1 flex flex-col overflow-hidden ml-64">
            <TopBar />
            <main className="flex-1 overflow-y-auto bg-gray-50 p-6">
              {children}
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
