const base = {
  width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
  strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true,
};

export const HomeIcon = () => (<svg {...base}><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>);
export const SettleIcon = () => (<svg {...base}><path d="M7 7h13l-4-4M17 17H4l4 4" /></svg>);
export const KittyIcon = () => (<svg {...base}><path d="M7 3h10M8 3v3l-2 3v11a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9l-2-3V3M6 12h12" /></svg>);
export const CrewIcon = () => (<svg {...base}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" /></svg>);
export const MeIcon = () => (<svg {...base}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>);
export const MoreIcon = () => (<svg {...base}><path d="M4 7h16M4 12h16M4 17h16" /></svg>);
export const ChevronIcon = () => (<svg {...base} width={20} height={20}><path d="M9 6l6 6-6 6" /></svg>);
export const ReceiptIcon = () => (
  <svg {...base} width={28} height={28} stroke="#B3261E" style={{ flexShrink: 0 }}><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M8 9h8M8 12h8M8 15h5" /></svg>
);
export const SpinnerIcon = () => (<svg {...base} width={26} height={26} className="spin"><path d="M12 3a9 9 0 1 0 9 9" /></svg>);
export const CalendarIcon = () => (<svg {...base}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>);
