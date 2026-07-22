import { Link } from "react-router-dom";

interface PublicPlaceholderPageProps {
  eyebrow: string;
  title: string;
  description: string;
}

export function PublicPlaceholderPage({
  eyebrow,
  title,
  description,
}: PublicPlaceholderPageProps) {
  return (
    <main className="grid min-h-screen place-items-center bg-stone-50 px-6 py-12">
      <section className="w-full max-w-xl rounded-[2rem] border border-stone-200 bg-white p-8 shadow-xl md:p-10">
        <Link to="/login" className="font-serif text-2xl font-bold text-emerald-800">
          Oikos
        </Link>
        <p className="mt-10 text-sm font-bold uppercase tracking-[0.2em] text-emerald-700">
          {eyebrow}
        </p>
        <h1 className="mt-3 font-serif text-4xl font-bold">{title}</h1>
        <p className="mt-4 leading-7 text-stone-600">{description}</p>
      </section>
    </main>
  );
}
