import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["backend/tests/**/*.test.ts"],
    env: {
      MARKET_DATA_PROVIDER: "synthetic",
      GROQ_API_KEY: "",
      GEMINI_API_KEY:"", OPENROUTER_API_KEY:"", TAVILY_API_KEY:"",
      GROQ_FREE_TIER_CONFIRMED:"true",GEMINI_FREE_TIER_CONFIRMED:"true",
      GROQ_CONCURRENCY:"8",GROQ_RPM:"1000",GROQ_TPM:"1000000",
      MONGODB_URI: "",
      JUDGE_ACCESS_CODE: "",
      COOKIE_SECURE: "false",
      MAX_POSITION_WEIGHT: "0.15",
      MAX_SECTOR_WEIGHT: "0.30",
      MIN_CASH_WEIGHT: "0.10",
      MAX_DRAWDOWN: "0.10",
    },
  },
});
