import { ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { media } from '@/lib/public';

/** Shared frame for staff sign-in screens. */
export function AuthShell({ title, description, children, footer }: { title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="grid min-h-screen bg-hotel-ivory lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-hotel-deep lg:block">
        <img src={media.hero} alt="" className="hero-drift absolute inset-0 h-full w-full object-cover opacity-70" />
        <div className="absolute inset-0 bg-gradient-to-t from-hotel-deep via-hotel-deep/20 to-transparent" />
        <div className="absolute bottom-12 left-12 right-12 text-hotel-ivory">
          <p className="eyebrow text-hotel-goldSoft">Staff operations</p>
          <p className="mt-2 font-serif text-4xl leading-tight">Every arrival, ready before they land.</p>
        </div>
      </div>
      <div className="flex items-center justify-center px-4 py-12">
        <div className="rise-in w-full max-w-sm">
          <BackButton />
          <Link to="/" className="mt-6 block font-serif text-xl text-hotel-deep">Grand Resort &amp; Spa</Link>
          <h1 className="mt-8 font-serif text-3xl text-hotel-deep">{title}</h1>
          {description && <p className="mt-1.5 text-sm text-hotel-warmGray">{description}</p>}
          <div className="mt-6">{children}</div>
          {footer && <p className="mt-6 text-sm text-hotel-warmGray">{footer}</p>}
        </div>
      </div>
    </main>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  return children ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{children}</p> : null;
}

export const fieldLabel = 'mb-1 block text-xs font-medium text-hotel-charcoal';

/** Returns to the page the visitor came from on this site, or to the home page. */
function BackButton() {
  const navigate = useNavigate();
  const location = useLocation();
  // React Router marks the first page of a visit with key "default"; there is nothing on this site to go back to.
  const cameFromSite = location.key !== 'default';
  return (
    <button
      type="button"
      onClick={() => (cameFromSite ? navigate(-1) : navigate('/'))}
      className="group inline-flex items-center gap-1.5 rounded-md py-1 pr-2 text-sm text-hotel-warmGray transition-colors hover:text-hotel-deep"
    >
      <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" aria-hidden />
      Back to website
    </button>
  );
}
