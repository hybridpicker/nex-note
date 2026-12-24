/** The mark of the assistant: a large and a small star. */
export default function SparkleIcon({ className = 'h-[18px] w-[18px]' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" aria-hidden>
      <path d="M10 5.5 11.8 11l5.2 1.8-5.2 1.8L10 20l-1.8-5.4L3 12.8 8.2 11zM18 3l.9 2.6 2.6.9-2.6.9L18 10l-.9-2.6-2.6-.9 2.6-.9z" />
    </svg>
  );
}
