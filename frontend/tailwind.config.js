export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Tokens semânticos do tema claro clínico.
        // `canvas` é o fundo da aplicação, `surface` são os cards/painéis,
        // `line` as bordas e `ink` a tinta (texto).
        primary: {
          DEFAULT: "var(--brand)",
          hover: "var(--brand-hover)",
          soft: "var(--brand-soft)",
        },
        secondary: "#0F766E",
        canvas: "#EEF1F6",
        surface: "#FFFFFF",
        line: "#D3DAE4",
        ink: {
          DEFAULT: "#0F172A",
          muted: "#64748B",
          soft: "#7C8A9E",
        },
        success: { DEFAULT: "#16A34A", soft: "#DCFCE7" },
        warning: { DEFAULT: "#D97706", soft: "#FEF3C7" },
        danger: { DEFAULT: "#DC2626", soft: "#FEE2E2" },
        // Tinta escura usada como texto sobre chips de cor forte (odontograma).
        neutral: "#0F172A",
      },
      boxShadow: {
        card: "0 1px 2px 0 rgb(15 23 42 / 0.04), 0 2px 6px -2px rgb(15 23 42 / 0.06)",
        lift: "0 2px 4px -1px rgb(15 23 42 / 0.06), 0 12px 24px -8px rgb(15 23 42 / 0.12)",
        pop: "0 24px 48px -16px rgb(15 23 42 / 0.28)",
        brand: "0 1px 2px 0 rgb(15 23 42 / 0.10), 0 6px 16px -6px var(--brand)",
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-in": "fade-in 150ms ease-out",
      },
    },
  },
  plugins: [],
};
