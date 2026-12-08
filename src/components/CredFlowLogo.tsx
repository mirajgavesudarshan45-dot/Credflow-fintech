interface CredFlowLogoProps {
  size?: number;
}

/**
 * Geometric wallet & payment-flow emblem in Deep Navy (#142B52) and Electric Blue (#2563EB).
 */
export function CredFlowLogo({ size = 30 }: CredFlowLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="32" height="32" rx="8" fill="#142B52" />
      {/* Stylized wallet body */}
      <rect
        x="6.5"
        y="9.5"
        width="16.5"
        height="13.5"
        rx="2.5"
        stroke="#FFFFFF"
        strokeWidth="2"
      />
      {/* Payment flow flap & arrow in Electric Blue */}
      <path
        d="M17 16.25H25.5"
        stroke="#60A5FA"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M22.5 13L26 16.25L22.5 19.5"
        stroke="#2563EB"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="14.5" cy="16.25" r="1.75" fill="#FFFFFF" />
    </svg>
  );
}
