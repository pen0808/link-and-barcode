import type { Config } from "tailwindcss";
const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: { extend: { colors: { ink: "#111111", muted: "#737373", line: "#e8e8e8" }, boxShadow: { soft: "0 8px 30px rgba(0,0,0,.04)" } } },
  plugins: []
};
export default config;
