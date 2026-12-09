const LINKEDIN = "https://www.linkedin.com/in/rohan-kumar-61b299365?utm_source=share_via&utm_content=profile&utm_medium=member_ios";
const WARNING = "WARNING - do not share this tool with anyone or you will be dead in next 48 hours ! 💀";

export default function Footer() {
  return (
    <footer className="mt-10 border-t border-line">
      <div className="mx-auto flex max-w-[1500px] flex-col items-center gap-4 px-4 py-10 text-center">
        <p className="font-doto text-3xl font-black tracking-wider text-foreground sm:text-5xl">
          made in INDIA with love <span className="font-sans">❤️</span>
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-5">
          <p className="font-doto text-xl font-bold uppercase tracking-widest text-muted sm:text-2xl">
            owner -{" "}
            <span className="glitch text-foreground" data-text="ROHAN KUMAR">
              ROHAN KUMAR
            </span>
          </p>
          <a
            href={LINKEDIN}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-accent px-4 py-1.5 text-xs font-bold text-accent transition hover:bg-accent hover:text-black"
          >
            Contact Rohan ↗
          </a>
        </div>
      </div>
      <div className="warning-strip overflow-hidden bg-red-600 py-2 text-sm font-extrabold uppercase tracking-wide text-white">
        <div className="warning-track">
          {[0, 1].map((k) => (
            <span key={k} aria-hidden={k === 1} className="px-8">
              {WARNING}
            </span>
          ))}
        </div>
      </div>
    </footer>
  );
}
