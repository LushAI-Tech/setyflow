import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { GlowRing, GradientBackground, Logo } from '@setlist/design-system'

/** Brand panel on the left (desktop), glass card with the form on the right. */
export function AuthLayout({
  eyebrow,
  headline,
  blurb,
  title,
  subtitle,
  children,
  footer,
}: {
  eyebrow: string
  headline: ReactNode
  blurb: string
  title: string
  subtitle: string
  children: ReactNode
  footer: ReactNode
}) {
  return (
    <main className="relative flex min-h-screen overflow-hidden bg-ink text-white">
      <GradientBackground />

      <div className="relative z-10 mx-auto grid w-full max-w-7xl grid-cols-1 gap-12 px-6 py-6 lg:grid-cols-2 lg:px-12">
        <section className="hidden flex-col lg:flex">
          <Link to="/" aria-label="Setyflow home">
            <Logo />
          </Link>

          <div className="flex flex-1 flex-col justify-center">
            <div className="relative mb-12 aspect-square w-full max-w-[340px]">
              <GlowRing />
              <div className="absolute inset-0 grid place-items-center">
                <div className="animate-float text-center">
                  <p className="text-6xl font-medium tracking-tight">24</p>
                  <p className="mt-2 text-sm tracking-[0.3em] text-white/70 uppercase">
                    Shows this year
                  </p>
                </div>
              </div>
            </div>

            <p className="mb-4 text-sm font-medium tracking-[0.35em] text-white/80 uppercase">
              {eyebrow}
            </p>
            <h1 className="text-5xl leading-[1.05] font-medium tracking-tight xl:text-6xl">
              {headline}
            </h1>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-white/80">{blurb}</p>
          </div>
        </section>

        <section className="flex flex-col items-center justify-center py-8">
          <Link to="/" aria-label="Setyflow home" className="mb-10 lg:hidden">
            <Logo />
          </Link>

          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-white/10 p-8 shadow-[0_30px_80px_-20px_rgba(10,0,40,0.8)] backdrop-blur-xl sm:p-10">
            <h2 className="text-3xl font-medium tracking-tight">{title}</h2>
            <p className="mt-2 text-white/70">{subtitle}</p>
            {children}
            <p className="mt-8 text-center text-sm text-white/70">{footer}</p>
          </div>
        </section>
      </div>
    </main>
  )
}
