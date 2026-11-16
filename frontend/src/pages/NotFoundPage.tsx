import { Link } from 'react-router-dom';
import { useLanguage } from '@/contexts/LanguageContext';

export function NotFoundPage() {
  const { t } = useLanguage();
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-6xl font-bold tracking-tight text-line-strong">404</p>
      <h1 className="text-lg font-semibold">{t.notFound.title}</h1>
      <Link to="/" className="rounded-xl bg-brand px-4 py-2.5 text-sm font-medium text-brand-ink hover:bg-brand-hover">
        {t.notFound.action}
      </Link>
    </div>
  );
}
