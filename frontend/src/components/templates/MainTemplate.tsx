// frontend/src/components/templates/MainTemplate.tsx
import { ReactNode } from 'react';
import { Navbar } from '../organisms/Navbar';

interface MainTemplateProps {
  children: ReactNode;
  title?: string;
}

export const MainTemplate = ({ children, title }: MainTemplateProps) => {
  return (
    <div className="min-h-screen w-full bg-slate-50 flex flex-col">
      {/* Barra de Navegación Superior */}
      <Navbar />

      {/* Contenido Principal a ancho completo */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {title && (
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-slate-800">{title}</h1>
          </div>
        )}

        <div className="w-full">
          {children}
        </div>
      </main>
    </div>
  );
};