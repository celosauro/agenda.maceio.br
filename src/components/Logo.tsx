import { useEffect, useState } from 'react';

interface LogoProps {
  className?: string;
}

function getCurrentDay(): string {
  return String(new Date().getDate()).padStart(2, '0');
}

export function Logo({ className = '' }: LogoProps) {
  const [day, setDay] = useState(getCurrentDay);

  // Atualiza o dia quando a página fica aberta durante a virada da meia-noite
  useEffect(() => {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const timer = setTimeout(
      () => setDay(getCurrentDay()),
      nextMidnight.getTime() - now.getTime() + 1000,
    );

    return () => clearTimeout(timer);
  }, [day]);

  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      role="img"
      aria-label={`Agenda Maceió — hoje é dia ${day}`}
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
        {day}
      </text>
    </svg>
  );
}
