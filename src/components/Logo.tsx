interface LogoProps {
  className?: string;
}

export function Logo({ className = '' }: LogoProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      role="img"
      aria-label="Agenda Maceió"
      className={`text-sky-500 ${className}`}
    >
      {/* Corpo do calendário */}
      <rect
        x="4"
        y="10"
        width="40"
        height="34"
        rx="6"
        fill="white"
        stroke="currentColor"
        strokeWidth="3"
      />

      {/* Cabeçalho colorido */}
      <rect x="4" y="10" width="40" height="12" rx="6" fill="currentColor" />
      <rect x="4" y="16" width="40" height="6" fill="currentColor" />

      {/* Pinos */}
      <rect x="14" y="4" width="4" height="12" rx="2" fill="currentColor" />
      <rect x="30" y="4" width="4" height="12" rx="2" fill="currentColor" />

      {/* Número do dia */}
      <text
        x="24"
        y="38"
        textAnchor="middle"
        fontFamily="Arial, sans-serif"
        fontSize="16"
        fontWeight="bold"
        fill="currentColor"
      >
        04
      </text>
    </svg>
  );
}
