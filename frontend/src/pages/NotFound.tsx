import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-hotel-ivory px-4 text-center">
      <p className="eyebrow">Page not found</p>
      <h1 className="display mt-3 text-4xl text-hotel-deep sm:text-5xl">This door doesn’t lead anywhere.</h1>
      <p className="mt-3 max-w-md text-hotel-warmGray">The page may have moved. Let’s get you back to the resort.</p>
      <div className="mt-7 flex gap-3"><Link to="/" className="btn-primary">Back to home</Link><Link to="/rooms" className="btn-outline">See rooms</Link></div>
    </main>
  );
}
